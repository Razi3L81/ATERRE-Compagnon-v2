//! Carte OBS : petit serveur HTTP local (127.0.0.1:2943) qui sert une page autonome
//! avec les valeurs de télémétrie en direct (SSE). OBS l'ajoute en source navigateur ;
//! les streamers l'intègrent telle quelle. Rien ne sort de la machine : bind local uniquement.

use tauri::{AppHandle, Manager};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};

const PORT: u16 = 2943;

const PAGE: &str = r#"<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>ATERRE Compagnon — carte OBS</title>
<style>
:root { --bg: rgba(12,15,19,.86); --line: rgba(168,180,194,.38); --ink: #d9e0e8; --dim: #8693a2; --accent: #d1232a; --ok: #9fd6a6; --warn: #e3a72f; --bad: #e0343a; }
* { box-sizing: border-box; }
body { margin: 0; background: transparent; font: 600 14px Bahnschrift, 'Segoe UI', sans-serif; color: var(--ink); }
#card { display: inline-block; min-width: 340px; background: var(--bg); border: 1px solid var(--line); border-left: 3px solid var(--accent); border-radius: 10px; padding: 12px 16px; }
#ship { font-size: 17px; letter-spacing: .06em; text-transform: uppercase; }
#mode { color: var(--dim); font-size: 11px; letter-spacing: .1em; text-transform: uppercase; margin-top: 2px; }
.row { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
.lab { width: 86px; color: var(--dim); font-size: 11px; letter-spacing: .06em; text-transform: uppercase; }
.bar { flex: 1; height: 9px; background: rgba(255,255,255,.09); border: 1px solid var(--line); position: relative; }
.bar i { position: absolute; inset: 0; width: 0%; background: var(--ok); transition: width .25s; }
.bar.low i { background: var(--warn); } .bar.crit i { background: var(--bad); }
.val { width: 74px; text-align: right; font-variant-numeric: tabular-nums; }
.hidden { display: none; }
#stale, #off { color: var(--warn); font-size: 12px; margin-top: 8px; letter-spacing: .06em; }
</style></head><body>
<div id="card">
  <div id="ship">—</div><div id="mode"></div>
  <div class="row" id="r-hull"><span class="lab">Coque</span><div class="bar"><i></i></div><span class="val"></span></div>
  <div class="row" id="r-shld"><span class="lab">Boucliers</span><div class="bar"><i></i></div><span class="val"></span></div>
  <div class="row" id="r-fuel"><span class="lab">Carburant</span><div class="bar"><i></i></div><span class="val"></span></div>
  <div class="row" id="r-qt"><span class="lab">Quantum</span><div class="bar"><i></i></div><span class="val"></span></div>
  <div class="row"><span class="lab">Vitesse</span><span class="val" id="speed" style="flex:1;text-align:left"></span><span id="gear" class="val"></span></div>
  <div id="stale" class="hidden">VALEURS FIGÉES — le jeu ne répond plus</div>
  <div id="off" class="hidden">En attente de la télémétrie du Compagnon…</div>
</div>
<script>
const set = (id, f, unit) => {
  const row = document.getElementById(id), bar = row.querySelector('.bar'), fill = bar.querySelector('i'), val = row.querySelector('.val');
  if (!f || f.na) { row.classList.add('hidden'); return; }
  row.classList.remove('hidden');
  const frac = f.frac != null ? f.frac : (f.max ? (f.num ?? 0) / f.max : null);
  if (frac != null) {
    bar.classList.remove('hidden');
    fill.style.width = `${Math.round(Math.min(1, Math.max(0, frac)) * 100)}%`;
    bar.classList.toggle('low', frac < .35); bar.classList.toggle('crit', frac < .15);
    val.textContent = f.text || `${Math.round(frac * 100)} %`;
  } else { bar.classList.add('hidden'); val.textContent = f.text ?? ''; }
};
let lastAt = 0;
const es = new EventSource('/events');
es.onmessage = (e) => {
  lastAt = Date.now();
  document.getElementById('off').classList.add('hidden');
  const t = JSON.parse(e.data);
  const v = t.values || {};
  document.getElementById('ship').textContent = v.veh_name?.text || '—';
  document.getElementById('mode').textContent = [v.location?.text, v.master_mode?.text].filter(Boolean).join(' · ');
  set('r-hull', v.hull); set('r-shld', v.shields); set('r-fuel', v.h2_fuel);
  set('r-qt', v.qt_state?.on || v.qt_eta?.text ? v.qt_eta : null);
  document.getElementById('speed').textContent = v.speed?.text ? `${v.speed.text} m/s` : '';
  document.getElementById('gear').textContent = v.gear?.on === true ? 'TRAIN SORTI' : v.gear?.on === false ? 'train rentré' : '';
};
window.setInterval(() => {
  const stale = lastAt > 0 && Date.now() - lastAt > 4000;
  document.getElementById('stale').classList.toggle('hidden', !stale);
  if (lastAt === 0) document.getElementById('off').classList.remove('hidden');
}, 1000);
</script></body></html>"#;

fn respond(stream: &mut TcpStream, status: &str, ctype: &str, body: Vec<u8>) -> std::io::Result<()> {
    let head = format!("HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n", body.len());
    stream.write_all(head.as_bytes())?;
    stream.write_all(&body)?;
    stream.flush()
}

fn handle(mut stream: TcpStream, app: AppHandle) {
    let mut reader = BufReader::new(match stream.try_clone() {
        Ok(s) => s,
        Err(_) => return,
    });
    let mut line = String::new();
    if reader.read_line(&mut line).is_err() {
        return;
    }
    // Consomme le reste des en-têtes
    loop {
        let mut l = String::new();
        match reader.read_line(&mut l) {
            Ok(0) => break,
            Ok(_) if l.trim().is_empty() => break,
            Ok(_) => {}
            Err(_) => return,
        }
    }
    let path = line.split_whitespace().nth(1).unwrap_or("/").to_string();
    let use_telemetry = app.state::<crate::telemetry::TelemetryState>().0.snapshot();

    if path.starts_with("/events") {
        let body = match serde_json::to_string(&use_telemetry) {
            Ok(j) => j,
            Err(_) => return,
        };
        let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-cache\r\nConnection: keep-alive\r\n\r\n");
        let _ = stream.write_all(format!("retry: 2000\ndata: {body}\n\n").as_bytes());
        // SSE : on laisse la connexion ouverte et on pousse la trame toutes les 250 ms
        loop {
            std::thread::sleep(std::time::Duration::from_millis(250));
            let snap = app.state::<crate::telemetry::TelemetryState>().0.snapshot();
            let body = match serde_json::to_string(&snap) {
                Ok(j) => j,
                Err(_) => break,
            };
            if stream.write_all(format!("data: {body}\n\n").as_bytes()).is_err() {
                break; // OBS a fermé la connexion
            }
        }
    } else if path.starts_with("/api") {
        let body = match serde_json::to_vec(&use_telemetry) {
            Ok(j) => j,
            Err(_) => return,
        };
        let _ = respond(&mut stream, "200 OK", "application/json", body);
    } else {
        let _ = respond(&mut stream, "200 OK", "text/html; charset=utf-8", PAGE.as_bytes().to_vec());
    }
}

/// Démarre le serveur (une fois, au lancement de l'app). Silencieux si le port est pris
/// (une autre instance tourne déjà) — la carte OBS n'est jamais bloquante pour le compagnon.
pub fn start_stream_server(app: AppHandle) {
    std::thread::spawn(move || {
        let listener = match TcpListener::bind(("127.0.0.1", PORT)) {
            Ok(l) => l,
            Err(_) => return,
        };
        for conn in listener.incoming() {
            match conn {
                Ok(s) => {
                    let app = app.clone();
                    std::thread::spawn(move || handle(s, app));
                }
                Err(_) => continue,
            }
        }
    });
}
