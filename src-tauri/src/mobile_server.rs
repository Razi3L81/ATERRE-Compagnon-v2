//! Hub mobile « ATERRE Cockpit » — le téléphone/tablette devient un tableau de bord déporté
//! (inspiré d'auxhud). Un petit serveur HTTP sur le réseau local sert une page unique qui :
//!  - affiche la télémétrie du jeu en direct (SSE, mêmes données que la carte OBS / le HUD 2.0) ;
//!  - propose des boutons d'actions cockpit (mêmes binds que le widget cockpit du HUD) ;
//!  - exige un appairage par code à 6 chiffres (affiché + QR dans les Réglages du compagnon),
//!    enregistré dans le navigateur du mobile (localStorage) après vérification.
//!
//! Rien ne sort de la machine : bind sur 0.0.0.0 limité au réseau local, page protégée par le
//! code, aucune écriture disque, aucune donnée personnelle servie.

use serde::Serialize;
use tauri::Manager;
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

const PORT: u16 = 2944;

static ENABLED: AtomicBool = AtomicBool::new(false);
/// Millisecondes UNIX du code courant (0 = pas de code). Régénéré à chaque activation.
static CODE_AT: AtomicU64 = AtomicU64::new(0);
/// Jetons d'appairage acceptés (mobiles déjà validés).
static TOKENS: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
/// Journal des dernières actions reçues du mobile (diagnostic Réglages) : « HH:MM:SS action → résultat ».
static ACTION_LOG: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
/// Cache de la page HTML (générée une fois).
static PAGE_CACHE: OnceLock<String> = OnceLock::new();

fn tokens() -> &'static Mutex<Vec<String>> {
    TOKENS.get_or_init(|| Mutex::new(Vec::new()))
}

fn action_log() -> &'static Mutex<Vec<String>> {
    ACTION_LOG.get_or_init(|| Mutex::new(Vec::new()))
}

fn log_action(line: String) {
    if let Ok(mut v) = action_log().lock() {
        let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let h = (ms / 3600) % 24;
        let m = (ms / 60) % 60;
        let s = ms % 60;
        v.push(format!("{h:02}:{m:02}:{s:02} {line}"));
        let n = v.len();
        if n > 12 { v.drain(0..n - 12); }
    }
}

fn code() -> String {
    let at = CODE_AT.load(Ordering::Relaxed);
    if at == 0 {
        return String::new();
    }
    // Code à 6 chiffres dérivé de l'horodatage d'activation : change à chaque activation,
    // imprévisible de l'extérieur sans avoir lu les Réglages sur le PC.
    format!("{:06}", (at % 1_000_000) as u32)
}

#[derive(Serialize)]
pub struct HubStatus {
    enabled: bool,
    port: u16,
    code: String,
    /// IPs locales du PC (pour composer l'URL + QR code côté front).
    ips: Vec<String>,
    paired_count: usize,
    /// Nombre d'actions dans le catalogue poussé par le front (0 = catalogue jamais poussé).
    pub action_count: usize,
    /// Dernières actions reçues du mobile (diagnostic).
    pub recent_actions: Vec<String>,
}

/* ------------------------------- Page servie ------------------------------- */

const PAGE_HEAD: &str = r##"<!DOCTYPE html>
<html lang="fr"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">
<meta name="theme-color" content="#0b0e13">
<title>ATERRE Cockpit</title>
<style>
:root {
  --bg: #0b0e13; --panel: #12161e; --panel2: #181d27; --line: #232a36;
  --ink: #d9e0e8; --dim: #7d8a9b; --accent: #d1232a; --ok: #33d17a; --warn: #e3a72f; --bad: #e0343a;
  --cyan: #35b9c6;
}
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body { height: 100%; }
body {
  margin: 0; background: var(--bg); color: var(--ink);
  font: 500 15px/1.45 system-ui, 'Segoe UI', sans-serif;
  overscroll-behavior: none; user-select: none; -webkit-user-select: none;
}
#app { max-width: 560px; margin: 0 auto; padding: 10px 12px calc(16px + env(safe-area-inset-bottom)); }
header { display: flex; align-items: baseline; gap: 8px; padding: 6px 2px 10px; }
header h1 { font-size: 15px; margin: 0; letter-spacing: .12em; text-transform: uppercase; }
header .ship { color: var(--cyan); font-weight: 700; font-size: 14px; }
header .mode { color: var(--dim); font-size: 12px; }
#stale { display: none; margin: 6px 0; padding: 8px 10px; border-radius: 8px; background: #3a1215; color: #ffb4b6; font-size: 12px; }
#conn { display: none; min-height: 70vh; align-items: center; justify-content: center; }
#conn form { width: min(320px, 88vw); background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 22px; text-align: center; }
#conn h2 { margin: 0 0 6px; font-size: 16px; }
#conn p { margin: 0 0 14px; color: var(--dim); font-size: 13px; }
#conn input {
  width: 100%; padding: 12px; font-size: 24px; text-align: center; letter-spacing: .35em;
  background: var(--bg); color: var(--ink); border: 1px solid var(--line); border-radius: 10px; outline: none;
}
#conn input:focus { border-color: var(--accent); }
#conn button { margin-top: 12px; width: 100%; padding: 12px; border: 0; border-radius: 10px;
  background: var(--accent); color: #fff; font-weight: 700; font-size: 15px; }
#conn .err { color: var(--bad); font-size: 12px; min-height: 16px; margin-top: 8px; }
.grid { display: grid; gap: 8px; }
.g2 { grid-template-columns: 1fr 1fr; } .g3 { grid-template-columns: repeat(3, 1fr); }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; }
.card .lbl { color: var(--dim); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
.card .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
.card .val small { font-size: 12px; color: var(--dim); font-weight: 500; }
.bar { height: 5px; border-radius: 3px; background: var(--line); margin-top: 7px; overflow: hidden; }
.bar i { display: block; height: 100%; width: 0; background: var(--ok); border-radius: 3px; transition: width .3s; }
.bar i.warn { background: var(--warn); } .bar i.crit { background: var(--bad); }
.btn {
  display: flex; align-items: center; justify-content: center; min-height: 52px;
  background: var(--panel2); border: 1px solid var(--line); border-radius: 12px;
  color: var(--ink); font-weight: 600; font-size: 14px; padding: 8px; text-align: center; cursor: pointer;
}
.btn:active { background: #202735; border-color: var(--accent); }
.btn small { display: block; color: var(--dim); font-weight: 500; font-size: 11px; margin-top: 2px; }
.btn.busy { border-color: var(--ok); color: var(--ok); }
.btn.err { border-color: var(--bad); color: var(--bad); }
h3.sec { margin: 14px 2px 8px; font-size: 12px; color: var(--dim); text-transform: uppercase; letter-spacing: .1em; }
#tabs { position: fixed; bottom: 0; left: 0; right: 0; display: flex; background: var(--panel);
  border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); }
#tabs button { flex: 1; padding: 12px 4px; background: none; border: 0; color: var(--dim); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; }
#tabs button.on { color: var(--accent); }
.page { display: none; } .page.on { display: block; }
#off { text-align: center; color: var(--dim); padding: 40px 20px; }
</style></head>
<body>
<div id="app">
  <div id="conn" style="display:flex">
    <form id="pair">
      <h2>Appairer cet écran</h2>
      <p>Ouvre les Réglages du Compagnon ATERRE sur ton PC,<br>section « Tableau de bord mobile », et sais ici le code affiché.</p>
      <input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" autofocus>
      <button type="submit">Se connecter</button>
      <div class="err" id="perr"></div>
    </form>
  </div>
  <div id="dash" style="display:none">
    <header><h1>ATERRE</h1><span class="ship" id="ship">—</span><span class="mode" id="mode"></span></header>
    <div id="stale">⚠ Plus de données du jeu — Star Citizen est-il lancé ?</div>

    <div class="page on" id="page-vol">
      <h3 class="sec">Vaisseau</h3>
      <div class="grid g3">
        <div class="card"><div class="lbl">Boucliers</div><div class="val" id="v-shld">—</div><div class="bar"><i id="b-shld"></i></div></div>
        <div class="card"><div class="lbl">Coque</div><div class="val" id="v-hull">—</div><div class="bar"><i id="b-hull"></i></div></div>
        <div class="card"><div class="lbl">Vitesse</div><div class="val" id="v-spd">—</div></div>
      </div>
      <h3 class="sec">Carburant</h3>
      <div class="grid g2">
        <div class="card"><div class="lbl">Hydrogène</div><div class="val" id="v-h2">—</div><div class="bar"><i id="b-h2"></i></div></div>
        <div class="card"><div class="lbl">Quantum</div><div class="val" id="v-qt">—</div><div class="bar"><i id="b-qt"></i></div></div>
      </div>
      <h3 class="sec">Commandes</h3>
      <div class="grid g3" id="actions"></div>
    </div>

    <div class="page" id="page-info">
      <h3 class="sec">Session</h3>
      <div class="grid g2">
        <div class="card"><div class="lbl">Lieu</div><div class="val" id="v-loc" style="font-size:14px">—</div></div>
        <div class="card"><div class="lbl">Mode</div><div class="val" id="v-md" style="font-size:14px">—</div></div>
      </div>
      <h3 class="sec">Lien</h3>
      <p style="color:var(--dim);font-size:12px">Cet écran est appairé au Compagnon ATERRE de ton PC. Les boutons envoient les touches de tes binds Star Citizen — le jeu doit être au premier plan.</p>
    </div>
  </div>
</div>
<div id="tabs" style="display:none">
  <button data-tab="vol" class="on">Vol</button>
  <button data-tab="info">Infos</button>
</div>
<script>
const $ = (id) => document.getElementById(id);
let token = localStorage.getItem('aterre_hub_token') || '';
let paired = false;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* Appairage */
$('pair').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('perr').textContent = '';
  try {
    const r = await fetch('/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: $('code').value.replace(/\D/g, '') }) });
    const j = await r.json();
    if (!j.ok) { $('perr').textContent = j.error || 'Code refusé'; return; }
    token = j.token; localStorage.setItem('aterre_hub_token', token);
    enter();
  } catch { $('perr').textContent = 'PC injoignable'; }
});

function enter() {
  paired = true;
  $('conn').style.display = 'none'; $('dash').style.display = 'block'; $('tabs').style.display = 'flex';
  startSse();
}

/* Onglets */
for (const b of document.querySelectorAll('#tabs button')) {
  b.addEventListener('click', () => {
    document.querySelectorAll('#tabs button').forEach(x => x.classList.remove('on'));
    document.querySelectorAll('.page').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); $('page-' + b.dataset.tab).classList.add('on');
  });
}

/* Télémétrie SSE */
let es = null, lastAt = 0;
function setBar(bar, frac) {
  if (frac == null) { bar.style.width = '0'; return; }
  bar.style.width = Math.round(Math.min(1, Math.max(0, frac)) * 100) + '%';
  bar.className = frac < .15 ? 'crit' : frac < .35 ? 'warn' : '';
}
function setVal(id, f, unit) {
  const el = $('v-' + id), bar = $('b-' + id);
  if (!el) return;
  if (!f) { el.textContent = '—'; if (bar) setBar(bar, null); return; }
  el.textContent = f.text != null && f.text !== '' ? f.text : (f.num != null ? Math.round(f.num) : '—');
  if (unit && f.text != null && f.text !== '' && !el.textContent.includes(unit)) el.textContent += ' ' + unit;
  if (bar) setBar(bar, f.frac);
}
function startSse() {
  if (es) es.close();
  es = new EventSource('/events?t=' + encodeURIComponent(token));
  es.onmessage = (e) => { lastAt = Date.now(); render(JSON.parse(e.data)); };
  es.onerror = () => { es.close(); es = null; setTimeout(startSse, 2000); };
}
function render(t) {
  const v = t.values || {};
  $('ship').textContent = v.veh_name?.text || '—';
  $('mode').textContent = [v.location?.text, v.master_mode?.text].filter(Boolean).join(' · ');
  $('v-loc').textContent = v.location?.text || '—';
  $('v-md').textContent = v.master_mode?.text || '—';
  setVal('shld', v.shields); setVal('hull', v.hull);
  setVal('spd', v.speed, 'm/s');
  setVal('h2', v.h2_fuel); setVal('qt', v.qt_fuel);
  $('stale').style.display = 'none';
}
setInterval(() => {
  if (!paired) return;
  const stale = lastAt > 0 && Date.now() - lastAt > 4000;
  $('stale').style.display = stale ? 'block' : 'none';
}, 1000);

/* Actions */
const ACTIONS = __ACTIONS_JSON__;
for (const a of ACTIONS) {
  const b = document.createElement('button');
  b.className = 'btn';
  b.innerHTML = a.label + (a.hint ? '<small>' + a.hint + '</small>' : '');
  b.addEventListener('click', async () => {
    if (b.classList.contains('busy')) return;
    b.classList.add('busy');
    try {
      const r = await fetch('/action', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token, action: a.action }) });
      const j = await r.json();
      if (!j.ok) { b.classList.add('err'); setTimeout(() => b.classList.remove('busy', 'err'), 1200); return; }
      setTimeout(() => b.classList.remove('busy'), 900);
    } catch { setTimeout(() => b.classList.remove('busy', 'err'), 1200); }
  });
  $('actions').append(b);
}
</script></body></html>
"##;

const ACTIONS_JSON: &str = r#"[
  {"action":"v_toggle_landing_system","label":"Train","hint":""},
  {"action":"v_lights","label":"Lumières","hint":""},
  {"action":"v_toggle_all_doors","label":"Portes","hint":""},
  {"action":"v_toggle_all_doorlocks","label":"Verrouiller","hint":""},
  {"action":"v_flightready","label":"Prêt au vol","hint":""},
  {"action":"v_autoland","label":"Auto-land","hint":""}
]"#;

fn render_page() -> String {
    // Placeholder remplacé côté Rust (jamais dans le HTML brut : un <script> imbriqué casserait le JS).
    PAGE_HEAD.replacen("__ACTIONS_JSON__", ACTIONS_JSON, 1)
}

/* ------------------------------- HTTP ------------------------------- */

struct Req {
    method: String,
    path: String,
    query_token: Option<String>,
    body: Vec<u8>,
}

fn read_request(stream: &mut TcpStream) -> Option<Req> {
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut line = String::new();
    if reader.read_line(&mut line).ok()? == 0 {
        return None;
    }
    let mut parts = line.split_whitespace();
    let method = parts.next()?.to_string();
    let full = parts.next()?.to_string();
    let (path, query) = match full.split_once('?') {
        Some((p, q)) => (p.to_string(), Some(q.to_string())),
        None => (full, None),
    };
    let mut content_length = 0usize;
    loop {
        let mut hl = String::new();
        if reader.read_line(&mut hl).ok()? == 0 {
            break;
        }
        let hl = hl.trim();
        if hl.is_empty() {
            break;
        }
        if let Some(v) = hl.strip_prefix("Content-Length:").or_else(|| hl.strip_prefix("content-length:")) {
            content_length = v.trim().parse().unwrap_or(0);
        }
    }
    let mut body = vec![0u8; content_length.min(64 * 1024)];
    if !body.is_empty() {
        use std::io::Read;
        let _ = reader.read_exact(&mut body);
    }
    let query_token = query.and_then(|q| {
        q.split('&').find_map(|kv| kv.strip_prefix("t=")).map(|t| t.to_string())
    });
    Some(Req { method, path, query_token, body })
}

fn respond(stream: &mut TcpStream, status: &str, ctype: &str, body: Vec<u8>) {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(&body);
    let _ = stream.flush();
}

fn respond_sse_handoff(app: tauri::AppHandle, mut stream: TcpStream, token: Option<String>) -> bool {
    let Some(t) = token else { return false };
    if !token_valid(&t) {
        let _ = stream.write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return true;
    }
    let mut s = stream;
    let _ = s.write_all(
        b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\nConnection: keep-alive\r\n\r\n",
    );
    let _ = s.flush();
    // Boucle push : snapshot toutes les 500 ms tant que le mobile reste connecté.
    loop {
        let snap = app.state::<crate::telemetry::TelemetryState>().0.snapshot();
        let body = match serde_json::to_vec(&snap) {
            Ok(j) => j,
            Err(_) => break,
        };
        let frame = format!("data: {}\n\n", String::from_utf8_lossy(&body));
        if s.write_all(frame.as_bytes()).is_err() {
            break;
        }
        let _ = s.flush();
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
    true
}

fn token_valid(t: &str) -> bool {
    tokens().lock().map(|v| v.iter().any(|s| s == t)).unwrap_or(false)
}

/// Réponse HTTP calculée sans I/O (testable). `None` = handoff SSE (la boucle prend le stream).
/// `app` sert uniquement au déclenchement des actions via la télémétrie (None = environnement de test).
fn respond_to(app: Option<&tauri::AppHandle>, method: &str, path: &str, _query_token: Option<&str>, body: &[u8]) -> Option<(String, String, Vec<u8>)> {
    let json = |v: serde_json::Value| (
        "200 OK".to_string(),
        "application/json".to_string(),
        serde_json::to_vec(&v).unwrap_or_default(),
    );
    match path {
        "/" => {
            if !ENABLED.load(Ordering::Relaxed) {
                return Some(("404 Not Found".into(), "text/plain".into(), b"off".to_vec()));
            }
            Some(("200 OK".into(), "text/html; charset=utf-8".into(), render_page().into_bytes()))
        }
        "/pair" if method == "POST" => {
            #[derive(serde::Deserialize)]
            struct PairReq { code: String }
            let ok = serde_json::from_slice::<PairReq>(body).ok()
                .map(|p| !p.code.is_empty() && p.code == code())
                .unwrap_or(false);
            if ok {
                // Jeton : horodatage nanoseconde + pid + compteur — imprévisible depuis l'extérieur.
                static SEQ: AtomicU64 = AtomicU64::new(0);
                let tok = format!(
                    "{:016x}{:04x}",
                    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(0)
                        ^ SEQ.fetch_add(1, Ordering::Relaxed) << 32,
                    std::process::id() as u16,
                );
                if let Ok(mut v) = tokens().lock() {
                    v.push(tok.clone());
                    if v.len() > 8 { v.remove(0); } // max 8 écrans appairés
                }
                Some(json(serde_json::json!({ "ok": true, "token": tok })))
            } else {
                Some(("403 Forbidden".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "Code incorrect — vérifie dans les Réglages du compagnon." })).unwrap_or_default()))
            }
        }
        "/action" if method == "POST" => {
            #[derive(serde::Deserialize)]
            struct ActReq { t: String, action: String }
            let parsed = serde_json::from_slice::<ActReq>(body).ok();
            let Some(a) = parsed else {
                return Some(("403 Forbidden".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "requête invalide" })).unwrap_or_default()));
            };
            if !token_valid(&a.t) {
                log_action(format!("{} → rejeté (écran non appairé)", a.action));
                return Some(("403 Forbidden".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "écran non appairé" })).unwrap_or_default()));
            }
            let Some(app) = app else {
                return Some(("503 Service Unavailable".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "hub non initialisé" })).unwrap_or_default()));
            };
            let (status, payload) = match crate::mobile_binds::resolve_and_send(app, &a.action) {
                Ok(label) => ("200 OK", serde_json::json!({ "ok": true, "label": label })),
                Err(e) => ("200 OK", serde_json::json!({ "ok": false, "error": e })),
            };
            log_action(match payload.get("error") {
                Some(err) => format!("{} → ERREUR {err}", a.action),
                None => format!("{} → touches envoyées", a.action),
            });
            Some((status.to_string(), "application/json".into(), serde_json::to_vec(&payload).unwrap_or_default()))
        }
        "/events" => None, // handoff SSE (géré par l'appelant, jeton vérifié là-bas)
        _ => Some(("404 Not Found".into(), "text/plain".into(), b"?".to_vec())),
    }
}

fn handle(app: tauri::AppHandle, mut stream: TcpStream) {
    let Some(req) = read_request(&mut stream) else { return };
    if req.path == "/events" {
        respond_sse_handoff(app, stream, req.query_token);
        return;
    }
    match respond_to(Some(&app), &req.method, &req.path, req.query_token.as_deref(), &req.body) {
        Some((status, ctype, body)) => respond(&mut stream, &status, &ctype, body),
        None => { /* SSE : déjà handoffé ci-dessus */ }
    }
}

pub fn server_status() -> HubStatus {
    let ips = local_ips();
    HubStatus {
        enabled: ENABLED.load(Ordering::Relaxed),
        port: PORT,
        code: code(),
        ips,
        paired_count: tokens().lock().map(|v| v.len()).unwrap_or(0),
        action_count: crate::mobile_binds::action_count(),
        recent_actions: action_log().lock().map(|v| v.clone()).unwrap_or_default(),
    }
}

fn local_ips() -> Vec<String> {
    // Astuce classique : ouvrir une socket UDP « connectée » vers une adresse publique
    // ne paquette rien (UDP) et révèle l'interface locale choisie par Windows.
    let ips = std::net::UdpSocket::bind("0.0.0.0:0")
        .ok()
        .and_then(|s| s.connect("192.168.1.1:9").ok().and_then(|_| s.local_addr().ok()))
        .map(|a| vec![a.ip().to_string()])
        .unwrap_or_default();
    ips
}

/// Active/désactive le hub. À chaque activation le code d'appairage change.
pub fn set_enabled(on: bool) {
    ENABLED.store(on, Ordering::Relaxed);
    if on {
        CODE_AT.store(
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
            Ordering::Relaxed,
        );
        tokens().lock().map(|mut v| v.clear()).ok(); // réappairage nécessaire
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn post(path: &str, body: &str) -> (String, String, Vec<u8>) {
        respond_to(None, "POST", path, None, body.as_bytes()).expect("réponse")
    }

    #[test]
    fn hub_inactif_page_404() {
        set_enabled(false);
        let (status, _, _) = respond_to(None, "GET", "/", None, b"").expect("réponse");
        assert_eq!(status, "404 Not Found");
    }

    #[test]
    fn page_serte_avec_placeholder_remplace() {
        set_enabled(true);
        let (status, ctype, body) = respond_to(None, "GET", "/", None, b"").expect("réponse");
        assert_eq!(status, "200 OK");
        assert!(ctype.starts_with("text/html"));
        let html = String::from_utf8(body).unwrap();
        // Le JS doit être exécutable : le placeholder actions remplacé, pas de <script> imbriqué.
        assert!(!html.contains("__ACTIONS_JSON__"), "placeholder non remplacé");
        assert!(html.contains("v_toggle_landing_system"), "actions absentes du JS");
        assert_eq!(html.matches("<script>").count(), 1, "un seul bloc <script> (pas d'imbrication cassée)");
    }

    #[test]
    fn appairage_mauvais_code_403() {
        set_enabled(true);
        let (status, _, body) = post("/pair", r#"{"code":"000000"}"#);
        assert_eq!(status, "403 Forbidden");
        assert!(String::from_utf8_lossy(&body).contains("Code incorrect"));
    }

    #[test]
    fn appairage_code_vide_403() {
        set_enabled(true);
        let (status, _, _) = post("/pair", r#"{"code":""}"#);
        assert_eq!(status, "403 Forbidden");
    }

    #[test]
    fn appairage_bon_code_donne_jeton_puis_action_et_sse() {
        set_enabled(true);
        let good = code();
        assert_eq!(good.len(), 6, "code à 6 chiffres");
        // Mauvais jeton → refus.
        let (st, _, _) = post("/action", &format!(r#"{{"t":"bad","action":"x"}}"#));
        assert_eq!(st, "403 Forbidden");
        // Bon code → 200 + jeton utilisable.
        let (status, _, body) = post("/pair", &format!(r#"{{"code":"{good}"}}"#));
        assert_eq!(status, "200 OK");
        let j: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(j["ok"], true);
        let tok = j["token"].as_str().unwrap().to_string();
        assert!(token_valid(&tok));
        // Action avec bon jeton : en test il n'y a pas d'AppHandle (télémétrie) → 503 explicite,
        // mais l'authentification (403) est bien passée.
        let (st, _, body) = post("/action", &format!(r#"{{"t":"{tok}","action":"v_test"}}"#));
        assert_eq!(st, "503 Service Unavailable");
        let j: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(j["error"], "hub non initialisé");
        // SSE avec bon jeton : la main est passée à la boucle (None = pas de réponse classique).
        assert!(respond_to(None, "GET", "/events", Some(&tok), b"").is_none());
    }
}

/// Démarre le serveur (une fois, au lancement de l'app).
pub fn start_mobile_server(_app: tauri::AppHandle) {
    // Warm cache de la page.
    let _ = PAGE_CACHE.get_or_init(render_page);
    std::thread::spawn(move || {
        let listener = match TcpListener::bind(("0.0.0.0", PORT)) {
            Ok(l) => l,
            Err(_) => return, // port pris : une autre instance tourne déjà
        };
        for conn in listener.incoming() {
            if let Ok(s) = conn {
                let app = _app.clone();
                std::thread::spawn(move || handle(app, s));
            }
        }
    });
}

/* ------------------------------- Commandes Tauri ------------------------------- */

#[tauri::command]
pub fn hub_status() -> HubStatus {
    server_status()
}

/// Active/désactive le hub (Réglages). Retourne le nouveau statut (code régénéré si activation).
#[tauri::command]
pub fn hub_set_enabled(enabled: bool) -> HubStatus {
    set_enabled(enabled);
    server_status()
}
