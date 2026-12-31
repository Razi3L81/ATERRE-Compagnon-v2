//! Page HTML du hub mobile « ATERRE Cockpit » : dashboard personnalisable.
//!
//! Une seule page autonome (HTML+CSS+JS inline) servie par mobile_server :
//!  - pages de cockpit composées de widgets (jauge, barre, valeur, pips, lampe, graphe, vaisseau, bouton) ;
//!  - éditeur intégré clic-glisser (palette, réordonnancement au doigt, tailles, attribution
//!    des champs de télémétrie ou des actions du jeu) ;
//!  - layout stocké sur le hub (mobile_server) et miroir dans le localStorage du PC (hub.ts),
//!    donc partagé entre tous les écrans appairés et conservé d'une session à l'autre.
//! Les données arrivent par SSE (/events), les actions partent en POST /action, les champs
//! et actions disponibles viennent de /fields et /actions.

pub const PAGE: &str = r##"<!DOCTYPE html>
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
header .ship { color: var(--cyan); font-weight: 700; font-size: 14px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
header .mode { color: var(--dim); font-size: 12px; }
#editBtn { background: var(--panel2); border: 1px solid var(--line); color: var(--dim); border-radius: 8px;
  padding: 4px 10px; font-size: 14px; }
#editBtn.on { color: var(--accent); border-color: var(--accent); }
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
.grid { display: grid; gap: 8px; grid-template-columns: repeat(3, 1fr); grid-auto-rows: 96px; align-content: start; }
.w.inserts { outline: 3px solid var(--cyan); outline-offset: 2px; }
.w.spacer { background: repeating-linear-gradient(135deg, #10141b 0 10px, #141926 10px 20px); }
.w { background: var(--panel); border: 1px solid var(--line); border-radius: 12px; padding: 10px 12px; min-width: 0; }
.w .lbl { color: var(--dim); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
.w .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
.w .val small { font-size: 12px; color: var(--dim); font-weight: 500; }
.w .bar { height: 5px; border-radius: 3px; background: var(--line); margin-top: 7px; overflow: hidden; }
.w .bar i { display: block; height: 100%; width: 0; background: var(--ok); border-radius: 3px; transition: width .3s; }
.w .bar i.warn { background: var(--warn); } .w .bar i.crit { background: var(--bad); }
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
  border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); z-index: 30; }
#tabs button { flex: 1; padding: 12px 2px; background: none; border: 0; color: var(--dim); font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
#tabs button.on { color: var(--accent); }
#tabs button.ntab { color: var(--cyan); }
.page { display: none; } .page.on { display: block; }
/* ------- éditeur ------- */
body.editing .w { border-style: dashed; border-color: var(--cyan); touch-action: none; }
body.editing .w .wtools { display: flex; }
.wtools { display: none; position: absolute; top: -14px; right: 6px; gap: 4px; z-index: 5; }
.w { position: relative; }
.wtools button { background: var(--panel2); border: 1px solid var(--line); color: var(--ink);
  border-radius: 6px; padding: 2px 7px; font-size: 12px; }
.w.dragging { opacity: .45; }
#palette { position: fixed; left: 0; right: 0; bottom: 49px; display: none; background: var(--panel);
  border-top: 1px solid var(--line); padding: 8px 10px calc(8px + env(safe-area-inset-bottom)); z-index: 25; }
#palette .row { display: flex; gap: 6px; overflow-x: auto; }
#palette button { flex: 0 0 auto; background: var(--panel2); border: 1px solid var(--line); color: var(--ink);
  border-radius: 10px; padding: 8px 12px; font-size: 13px; font-weight: 600; }
#palette .pages { display: flex; gap: 6px; margin-top: 8px; }
#palette .pages button { color: var(--dim); font-size: 12px; padding: 6px 10px; }
/* ------- widgets ------- */
.gauge svg { width: 100%; display: block; }
.gauge .val { position: relative; margin-top: -34%; text-align: center; }
.gauge .lbl { text-align: center; margin-top: -4px; }
#shld-faces { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
#shld-faces .face { background: var(--panel2); border: 1px solid var(--line); border-radius: 8px; padding: 8px 10px; }
#shld-faces .face .fl { font-size: 10px; color: var(--dim); text-transform: uppercase; letter-spacing: .08em; }
#shld-faces .face .fv { font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; }
.shipsvg { width: 100%; display: block; }
.qrow { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 2px; border-bottom: 1px solid var(--line); }
.qrow:last-child { border-bottom: 0; }
.qrow .k { color: var(--dim); }
.qrow .v { font-weight: 600; font-variant-numeric: tabular-nums; }
#act-search { width: 100%; padding: 10px 12px; margin: 8px 0; background: var(--panel); color: var(--ink);
  border: 1px solid var(--line); border-radius: 10px; font-size: 14px; outline: none; }
#act-search:focus { border-color: var(--accent); }
.cat-title { font-size: 11px; color: var(--dim); text-transform: uppercase; letter-spacing: .1em; margin: 12px 2px 6px; }
.act-btn { min-height: 44px; }
.act-btn small { font-size: 10px; }
.ann { display: flex; flex-wrap: wrap; gap: 6px; }
.lampdot { width: 18px; height: 18px; border-radius: 50%; background: var(--line); display: inline-block; }
.lampdot.on { background: var(--bad); box-shadow: 0 0 8px var(--bad); }
/* Widget interactif (action attribuée) : badge + flash au déclenchement */
.w.act { cursor: pointer; }
.act-badge { position: absolute; top: -10px; left: 10px; background: var(--panel2); border: 1px solid var(--line);
  color: var(--cyan); border-radius: 8px; padding: 1px 6px; font-size: 11px; z-index: 4; }
.w.flash-ok { border-color: var(--ok) !important; box-shadow: 0 0 10px rgba(51,209,122,.35); }
.w.flash-err { border-color: var(--bad) !important; box-shadow: 0 0 10px rgba(224,52,58,.35); }
/* modal */
#modal { position: fixed; inset: 0; background: rgba(4,6,9,.7); display: none; align-items: center; justify-content: center; z-index: 50; }
#modal .box { width: min(360px, 92vw); max-height: 80vh; overflow: auto; background: var(--panel);
  border: 1px solid var(--line); border-radius: 14px; padding: 16px; }
#modal h3 { margin: 0 0 10px; font-size: 15px; }
#modal select, #modal input[type=text] { width: 100%; padding: 10px; background: var(--bg); color: var(--ink);
  border: 1px solid var(--line); border-radius: 10px; font-size: 14px; margin-bottom: 8px; }
#modal .row2 { display: flex; gap: 8px; }
#modal .row2 button { flex: 1; padding: 10px; border: 0; border-radius: 10px; font-weight: 700; }
#modal .ok { background: var(--accent); color: #fff; }
#modal .ko { background: var(--panel2); color: var(--ink); border: 1px solid var(--line); }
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
    <header><h1>ATERRE</h1><span class="ship" id="ship">—</span><span class="mode" id="mode"></span><button id="editBtn" type="button">✎</button></header>
    <div id="stale">⚠ Plus de données du jeu — Star Citizen est-il lancé ?</div>
    <div id="pagebox"></div>
  </div>
</div>

<div id="palette">
  <div class="row" id="pal-types"></div>
  <div class="pages">
    <button id="pg-add" type="button">+ Page</button>
    <button id="pg-ren" type="button">✎ Renommer</button>
    <button id="pg-del" type="button">🗑 Supprimer page</button>
  </div>
</div>

<div id="tabs"></div>

<div id="modal"><div class="box">
  <h3 id="modal-title">Paramétrer</h3>
  <div id="modal-body"></div>
  <div class="row2"><button class="ko" id="modal-ko" type="button">Annuler</button><button class="ok" id="modal-ok" type="button">OK</button></div>
</div></div>

<script>
const $ = (id) => document.getElementById(id);
let token = localStorage.getItem('aterre_hub_token') || '';
let paired = false, EDIT = false, curPage = 0;
let LAYOUT = null, GAME_ACTIONS = [], FIELDS = [];

/* ---------- layout par défaut (utilisé si aucun layout stocké sur le hub) ---------- */
const DEFAULT_LAYOUT = { pages: [
  { name: 'Vol', widgets: [
    { t: 'ship', size: 2, label: 'Boucliers' },
    { t: 'gauge', field: 'hull', size: 1 },
    { t: 'gauge', field: 'h2_fuel', size: 1 },
    { t: 'gauge', field: 'qt_fuel', size: 1 },
    { t: 'value', field: 'speed', size: 1 },
    { t: 'value', field: 'qt_eta', size: 1 },
    { t: 'graph', field: 'speed', size: 3 },
    { t: 'button', action: 'v_toggle_landing_system', label: 'Train' },
    { t: 'button', action: 'v_lights', label: 'Lumières' },
    { t: 'button', action: 'v_toggle_all_doors', label: 'Portes' },
    { t: 'button', action: 'v_toggle_all_doorlocks', label: 'Verrouiller' },
    { t: 'button', action: 'v_flightready', label: 'Prêt au vol' },
    { t: 'button', action: 'v_light_amplification_toggle', label: 'Ampli. lum.' },
  ]},
  { name: 'Puissance', widgets: [
    { t: 'pip', field: 'pwr_weapons', size: 1 },
    { t: 'pip', field: 'pwr_shields', size: 1 },
    { t: 'pip', field: 'pwr_engines', size: 1 },
    { t: 'value', field: 'pwr_all', size: 1 },
    { t: 'lamp', field: 'ann_shld', size: 1 },
    { t: 'lamp', field: 'ann_misl', size: 1 },
    { t: 'lamp', field: 'ann_pwr', size: 1 },
    { t: 'lamp', field: 'ann_cool', size: 1 },
    { t: 'graph', field: 'main_ms', size: 3 },
  ]},
  { name: 'Armes', widgets: [
    { t: 'value', field: 'wpn_ready_count', size: 1 },
    { t: 'value', field: 'wpn_total_count', size: 1 },
    { t: 'value', field: 'wpn_decoys', size: 1 },
    { t: 'gauge', field: 'hull', size: 1 },
    { t: 'value', field: 'qt_state', size: 1 },
    { t: 'value', field: 'qt_dest', size: 2 },
    { t: 'value', field: 'qt_dist', size: 1 },
    { t: 'value', field: 'qt_eta', size: 1 },
    { t: 'button', action: 'v_eject', label: 'Éjecter' },
  ]},
]};

/* ---------- appairage ---------- */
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

async function enter() {
  paired = true;
  $('conn').style.display = 'none'; $('dash').style.display = 'block'; $('tabs').style.display = 'flex';
  startSse();
  await loadLayout();
  paintPages(); renderWidgets();
  loadGameActions(); loadFields();
}

/* ---------- SSE ---------- */
let es = null, lastAt = 0;
function startSse() {
  if (es) es.close();
  es = new EventSource('/events?t=' + encodeURIComponent(token));
  es.onmessage = (e) => { lastAt = Date.now(); render(JSON.parse(e.data)); };
  es.onerror = () => { es.close(); es = null; setTimeout(startSse, 2000); };
}
setInterval(() => {
  if (!paired) return;
  $('stale').style.display = (lastAt > 0 && Date.now() - lastAt > 4000) ? 'block' : 'none';
}, 1000);

/* ---------- layout : onglets pages ---------- */
function paintPages() {
  const L = layout();
  const tabs = $('tabs'); tabs.innerHTML = '';
  L.pages.forEach((p, i) => {
    const b = document.createElement('button');
    b.textContent = p.name; b.className = i === curPage ? 'on' : '';
    if (EDIT) b.classList.add('ntab');
    b.addEventListener('click', () => { curPage = i; paintPages(); renderWidgets(); });
    tabs.append(b);
  });
  $('pg-ren').textContent = '✎ ' + (L.pages[curPage]?.name || '');
}
function reflowPage(p) {
  const placed = [];
  for (const w of p.widgets) {
    const size = w.size || 1;
    let y = 1, x = 1, found = false;
    for (y = 1; y < 200 && !found; y++) {
      for (x = 1; x <= 4 - size; x++) {
        const clash = placed.some((o) => o.y === y && (o.x || 1) < x + size && (o.x || 1) + (o.size || 1) > x);
        if (!clash) { found = true; break; }
      }
      if (found) break;
    }
    w.x = x; w.y = y;
    placed.push(w);
  }
}
function layout() {
  const L = LAYOUT || DEFAULT_LAYOUT;
  // Approche séquence : les anciennes coordonnées x/y sont supprimées —
  // la disposition est simplement l'ordre des tuiles.
  for (const p of L.pages) for (const w of p.widgets) { delete w.x; delete w.y; }
  return L;
}
async function loadLayout() {
  try {
    const r = await fetch('/layout?t=' + encodeURIComponent(token));
    const j = await r.json();
    if (j.layout && j.layout.pages?.length) { LAYOUT = j.layout; curPage = 0; return; }
  } catch { /* hors ligne : défaut */ }
  LAYOUT = null;
}
async function saveLayout() {
  try {
    await fetch('/layout', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ t: token, layout: layout() }) });
  } catch { /* le hub retiendra à la prochaine sauvegarde */ }
}

/* ---------- rendu des widgets ---------- */
function updateFrac(el, f) {
  if (!f) { el.textContent = '—'; return; }
  el.textContent = f.text != null && f.text !== '' ? f.text : (f.num != null ? Math.round(f.num) : '—');
}
function barColor(frac) { return frac == null ? '' : frac < .15 ? 'crit' : frac < .35 ? 'warn' : ''; }

function makeWidget(w) {
  const d = document.createElement('div');
  d.className = 'w';
  // Placement libre : position explicite (colonne + ligne), rien ne tasse tout seul.
  d.style.gridColumn = 'span ' + (w.size || 1);
  d.style.gridRow = 'span ' + (w.h || ((w.t === 'gauge' || w.t === 'ship' || w.t === 'graph') ? 2 : 1));
  const label = () => d.querySelector('.lbl');
  let update = () => {};
  switch (w.t) {
    case 'gauge': {
      d.classList.add('gauge');
      d.innerHTML = '<svg viewBox="0 0 100 62"><path d="M 14 54 A 40 40 0 1 1 86 54" fill="none" stroke="var(--line)" stroke-width="9" stroke-linecap="round" pathLength="100"/><path class="arc" d="M 14 54 A 40 40 0 1 1 86 54" fill="none" stroke="var(--ok)" stroke-width="9" stroke-linecap="round" pathLength="100" stroke-dasharray="0 100"/></svg><div class="val">—</div><div class="lbl"></div>';
      d.querySelector('.lbl').textContent = w.label || fieldName(w.field);
      const arc = d.querySelector('.arc'), val = d.querySelector('.val');
      update = (v) => {
        const f = v[w.field];
        const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
        arc.setAttribute('stroke-dasharray', (frac == null ? 0 : Math.round(frac * 100)) + ' 100');
        arc.setAttribute('stroke', frac == null ? 'var(--dim)' : frac < .15 ? 'var(--bad)' : frac < .35 ? 'var(--warn)' : 'var(--ok)');
        updateFrac(val, f);
      };
      break;
    }
    case 'bar': {
      d.innerHTML = '<div class="lbl"></div><div class="val">—</div><div class="bar"><i></i></div>';
      d.querySelector('.lbl').textContent = w.label || fieldName(w.field);
      const val = d.querySelector('.val'), ib = d.querySelector('.bar i');
      update = (v) => {
        const f = v[w.field];
        updateFrac(val, f);
        const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
        ib.style.width = (frac == null ? 0 : Math.round(frac * 100)) + '%';
        ib.className = barColor(frac);
      };
      break;
    }
    case 'value': {
      d.innerHTML = '<div class="lbl"></div><div class="val">—</div>';
      d.querySelector('.lbl').textContent = w.label || fieldName(w.field);
      const val = d.querySelector('.val');
      update = (v) => {
        const f = v[w.field];
        val.textContent = f ? (f.text ?? (f.num != null ? f.num : '—')) : '—';
      };
      break;
    }
    case 'pip': {
      d.innerHTML = '<div class="lbl"></div><div class="pips" style="display:flex;gap:3px;margin-top:6px"></div>';
      d.querySelector('.lbl').textContent = w.label || fieldName(w.field);
      const box = d.querySelector('.pips');
      update = (v) => {
        const f = v[w.field];
        const n = f?.num != null ? Math.round(f.num) : null;
        const max = f?.max != null ? Math.round(f.max) : null;
        if (n == null || !max) { box.innerHTML = '<span style="color:var(--dim);font-size:12px">—</span>'; return; }
        if (box.childElementCount !== max) { box.innerHTML = ''; for (let i = 0; i < max; i++) box.append(document.createElement('i')); }
        [...box.children].forEach((el, i) => el.style.background = i < n ? 'var(--cyan)' : 'var(--line)');
      };
      break;
    }
    case 'lamp': {
      d.innerHTML = '<div class="lbl"></div><div class="ann" style="margin-top:8px"><span class="lampdot"></span></div><div class="val" style="font-size:13px">nominal</div>';
      d.querySelector('.lbl').textContent = w.label || fieldName(w.field);
      const dot = d.querySelector('.lampdot'), txt = d.querySelector('.val');
      update = (v) => {
        const f = v[w.field];
        const on = f?.on === true;
        dot.className = 'lampdot' + (on ? ' on' : '');
        txt.textContent = f ? (f.text || (on ? 'alerte' : 'nominal')) : '—';
        txt.style.color = on ? 'var(--bad)' : 'var(--dim)';
      };
      break;
    }
    case 'graph': {
      d.innerHTML = '<div class="lbl"></div><canvas height="70" style="width:100%;display:block;margin-top:6px"></canvas>';
      d.querySelector('.lbl').textContent = w.label || fieldName(w.field);
      const cv = d.querySelector('canvas'), ctx = cv.getContext('2d');
      const samples = [];
      update = (v) => {
        const f = v[w.field];
        if (f?.num != null) { samples.push(f.num); if (samples.length > 90) samples.shift(); }
        const W = cv.clientWidth || 300, H = 70;
        if (cv.width !== W * devicePixelRatio) { cv.width = W * devicePixelRatio; cv.height = H * devicePixelRatio; }
        ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
        ctx.clearRect(0, 0, W, H);
        if (samples.length < 2) return;
        const min = Math.min(...samples), max = Math.max(...samples), rng = (max - min) || 1;
        ctx.strokeStyle = 'var(--line)'; ctx.globalAlpha = .4;
        ctx.strokeStyle = '#232a36';
        ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
        ctx.globalAlpha = 1; ctx.strokeStyle = '#35b9c6'; ctx.lineWidth = 2; ctx.beginPath();
        samples.forEach((s, i) => {
          const x = i / (samples.length - 1) * (W - 4) + 2;
          const y = H - 6 - (s - min) / rng * (H - 12);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        ctx.stroke(); ctx.lineWidth = 1;
      };
      break;
    }
    case 'ship': {
      d.innerHTML = '<div class="lbl"></div>' +
        '<svg class="shipsvg" viewBox="0 0 120 70">' +
        '<rect x="30" y="10" width="60" height="50" rx="6" fill="var(--panel2)" stroke="var(--line)"/>' +
        '<rect id="sf-left" x="20" y="10" width="9" height="50" rx="4" fill="var(--ok)"/>' +
        '<rect id="sf-right" x="91" y="10" width="9" height="50" rx="4" fill="var(--ok)"/>' +
        '<rect id="sf-front" x="30" y="2" width="60" height="7" rx="3" fill="var(--ok)"/>' +
        '<rect id="sf-back" x="30" y="61" width="60" height="7" rx="3" fill="var(--ok)"/>' +
        '<text x="60" y="41" text-anchor="middle" fill="var(--dim)" font-size="9" id="sff-hull">—</text></svg>';
      d.querySelector('.lbl').textContent = w.label || 'Boucliers';
      const set = (id, f) => { const el = $(id); if (el) el.setAttribute('fill', f?.frac == null ? 'var(--line)' : f.frac < .15 ? 'var(--bad)' : f.frac < .35 ? 'var(--warn)' : 'var(--ok)'); };
      update = (v) => {
        set('sf-front', v.shield_front); set('sf-back', v.shield_back); set('sf-left', v.shield_left); set('sf-right', v.shield_right);
        const h = $('sff-hull'); if (h) h.textContent = v.hull?.text || '';
      };
      break;
    }
    case 'toggle': {
      // Interrupteur : ON/OFF (état réel si champ bool relié, sinon bascule interne),
      // action ON ou OFF déclenchée selon l'état.
      d.innerHTML = '<div class="lbl"></div><div class="val" style="font-size:26px"></div>';
      const labelFn = d.querySelector('.lbl'), tval = d.querySelector('.val');
      labelFn.textContent = w.label || 'Toggle';
      let tst = false;
      update = (v) => {
        const f = w.field ? v[w.field] : null;
        if (f) {
          if (f.on === true) tst = true;
          else if (f.on === false) tst = false;
          else {
            const t = String(f.text || '').trim().toUpperCase();
            if (t === 'ON' || t === 'TRUE' || t === 'OUI') tst = true;
            else if (t === 'OFF' || t === 'FALSE' || t === 'NON') tst = false;
            else if (typeof f.num === 'number') tst = f.num > 0;
          }
        }
        tval.textContent = tst ? 'ON' : 'OFF';
        tval.style.color = tst ? 'var(--ok)' : 'var(--bad)';
      };
      d._getToggle = () => tst;
      d._setToggle = (x) => { tst = x; };
      break;
    }
    case 'spacer': {
      d.classList.add('spacer');
      break;
    }
    case 'button': {
      d.style.padding = '0'; d.style.border = '0'; d.style.background = 'none';
      const b = mkBtn({ action: w.action, label: w.label || w.action });
      d.append(b);
      break;
    }
    default: { d.innerHTML = '<div class="lbl">?</div>'; }
  }
  d.dataset.wtype = w.t;
  // Action optionnelle sur N'IMPORTE quel widget (jauge, valeur, lampe, graphe…) :
  // un appui déclenche l'action du jeu via le SDK (badge ⚡ = widget interactif).
  if (w.t === 'toggle' && (w.action || w.action2)) {
    d.classList.add('act');
    const badge = document.createElement('span');
    badge.className = 'act-badge'; badge.textContent = '⚡';
    d.append(badge);
    d.addEventListener('click', () => {
      if (EDIT || d._dragged) return;
      const st = d._getToggle ? d._getToggle() : false;
      const act = st ? (w.action2 || w.action) : (w.action || w.action2);
      if (!act) return;
      if (!w.field && d._setToggle) d._setToggle(!st);
      fireAction(act, d);
    });
  } else if (w.action && w.t !== 'button' && w.t !== 'toggle') {
    d.classList.add('act');
    const badge = document.createElement('span');
    badge.className = 'act-badge'; badge.textContent = '⚡';
    d.append(badge);
    d.addEventListener('click', () => { if (EDIT || d._dragged) return; fireAction(w.action, d); });
  }
  d._update = update;
  return d;
}

function fieldName(id) {
  if (!id) return '—';
  const f = FIELDS.find((x) => x.id === id);
  return f ? (f.long_label || f.label) : String(id).replace(/_/g, ' ');
}

function renderWidgets() {
  const L = layout();
  const box = $('pagebox'); box.innerHTML = '';
  const page = L.pages[curPage];
  if (!page) return;
  const grid = document.createElement('div');
  grid.className = 'grid';
  page.widgets.forEach((w, i) => {
    const d = makeWidget(w);
    d.dataset.idx = i;
    wireEditor(d, i);
    grid.append(d);
  });
  box.append(grid);
  // premier rendu avec les dernières valeurs connues
  if (lastSnapshot) grid.querySelectorAll('.w').forEach((d) => d._update(lastSnapshot.values || {}));
}

/* ---------- mise à jour temps réel ---------- */
let lastSnapshot = null;
function render(t) {
  lastSnapshot = t;
  const v = t.values || {};
  $('ship').textContent = v.veh_name?.text || '—';
  $('mode').textContent = [v.location?.text, v.master_mode?.text].filter(Boolean).join(' · ');
  document.querySelectorAll('.w').forEach((d) => d._update && d._update(v));
}

/* ---------- actions ---------- */
/* Déclenche une action et fait clignoter le widget appelant (vert = ok, rouge = refus). */
function fireAction(action, el) {
  if (el._busy) return;
  el._busy = true;
  const flash = (ok) => {
    el.classList.toggle('flash-ok', ok); el.classList.toggle('flash-err', !ok);
    window.setTimeout(() => { el.classList.remove('flash-ok', 'flash-err'); el._busy = false; }, ok ? 900 : 1500);
  };
  fetch('/action', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ t: token, action }) })
    .then(r => r.json())
    .then(j => flash(!!j.ok))
    .catch(() => flash(false));
}

function mkBtn(a) {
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
      if (!j.ok) { b.classList.add('err'); b.title = j.error || 'refusé'; setTimeout(() => b.classList.remove('busy', 'err'), 1500); return; }
      setTimeout(() => b.classList.remove('busy'), 900);
    } catch { setTimeout(() => b.classList.remove('busy', 'err'), 1500); }
  });
  return b;
}

function loadGameActions() {
  fetch('/actions?t=' + encodeURIComponent(token)).then(r => r.json()).then((l) => { if (Array.isArray(l)) GAME_ACTIONS = l; }).catch(() => undefined);
}
function loadFields() {
  fetch('/fields?t=' + encodeURIComponent(token)).then(r => r.json()).then((l) => { if (Array.isArray(l)) FIELDS = l; }).catch(() => undefined);
}

/* ---------- éditeur ---------- */
const PALETTE = [
  { t: 'gauge', label: '⏱ Jauge' }, { t: 'bar', label: '▬ Barre' }, { t: 'value', label: '123 Valeur' },
  { t: 'pip', label: '▮▮ Pips' }, { t: 'lamp', label: '● Lampe' }, { t: 'graph', label: '📈 Graphe' },
  { t: 'ship', label: '✈ Vaisseau' }, { t: 'button', label: '⬒ Bouton' },
  { t: 'spacer', label: '␣ Vide' },
];
function initPalette() {
  const row = $('pal-types'); row.innerHTML = '';
  for (const p of PALETTE) {
    const b = document.createElement('button'); b.textContent = p.label; b.type = 'button';
    b.addEventListener('click', () => addWidget(p.t));
    row.append(b);
  }
}
function addWidget(t) {
  const L = layout();
  const w = t === 'button' ? { t, action: 'v_lights', label: 'Lumières' }
    : t === 'toggle' ? { t, action: 'v_power_set_shields_on', action2: 'v_power_set_shields_off', label: 'Toggle' }
    : t === 'spacer' ? { t, size: 1 }
    : { t, field: defaultFieldFor(t), size: 1 };
  if (t === 'ship' || t === 'graph') w.size = 2;
  L.pages[curPage].widgets.push(w);
  renderWidgets(); saveLayout();
}
function defaultFieldFor(t) {
  if (t === 'pip') return 'pwr_weapons';
  if (t === 'lamp') return 'ann_shld';
  return 'hull';
}

function wireEditor(d, idx) {
  if (!EDIT) return;
  const tools = document.createElement('div');
  tools.className = 'wtools';
  const mk = (txt, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.addEventListener('click', fn); return b; };
  tools.append(
    mk('⇔', () => { const w = layout().pages[curPage].widgets[idx]; w.size = ((w.size || 1) % 3) + 1; renderWidgets(); saveLayout(); }),
    mk('⚙', () => paramWidget(idx)),
    mk('✕', () => { layout().pages[curPage].widgets.splice(idx, 1); renderWidgets(); saveLayout(); }),
  );
  d.append(tools);
  d.addEventListener('pointerdown', (e) => dragStart(e, d, idx));
}

function dragStart(e, d, idx) {
  if (!EDIT || e.target.closest('button')) return;
  d.setPointerCapture(e.pointerId);
  d.classList.add('dragging');
  d._dragged = false;
  const sx = e.clientX, sy = e.clientY;
  let moved = false, insertAt = idx;
  const move = (ev) => {
    if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
    moved = true; d._dragged = true;
    let target = null;
    for (const sib of [...d.parentElement.children]) {
      if (sib === d) continue;
      const r = sib.getBoundingClientRect();
      if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top - 6 && ev.clientY <= r.bottom + 6) target = sib;
    }
    for (const sib of [...d.parentElement.children]) sib.classList.toggle('inserts', sib === target);
    insertAt = target ? Number(target.dataset.idx) : idx;
  };
  const up = () => {
    d.classList.remove('dragging');
    d.removeEventListener('pointermove', move);
    d.removeEventListener('pointerup', up);
    for (const sib of d.parentElement.children) sib.classList.remove('inserts');
    if (moved && insertAt !== idx) {
      const ws = layout().pages[curPage].widgets;
      const [m] = ws.splice(idx, 1);
      ws.splice(insertAt, 0, m);
    }
    renderWidgets(); saveLayout();
  };
  d.addEventListener('pointermove', move);
  d.addEventListener('pointerup', up);
}

/* ---------- modal de paramétrage ---------- */
let modalCb = null;
function openModal(title, buildBody, cb) {
  $('modal-title').textContent = title;
  const body = $('modal-body'); body.innerHTML = '';
  buildBody(body);
  $('modal').style.display = 'flex';
  modalCb = cb;
}
$('modal-ko').addEventListener('click', () => { $('modal').style.display = 'none'; modalCb = null; });
$('modal-ok').addEventListener('click', () => { if (modalCb) modalCb(); $('modal').style.display = 'none'; modalCb = null; });

function paramWidget(idx) {
  const w = layout().pages[curPage].widgets[idx];
  openModal('Paramétrer le widget', (body) => {
    if (w.t === 'spacer') {
      const hi = document.createElement('div'); hi.style.cssText = 'color:var(--dim);font-size:13px;padding:10px 0';
      hi.textContent = 'Tuile vide : r\u00e9glez uniquement sa taille pour caler les tuiles suivantes.';
      body.append(hi);
    } else if (w.t === 'button') {
      const sel = document.createElement('select');
      const cats = new Map();
      for (const a of GAME_ACTIONS) { if (!cats.has(a.category)) cats.set(a.category, []); cats.get(a.category).push(a); }
      for (const [cat, list] of cats) {
        const og = document.createElement('optgroup'); og.label = cat;
        for (const a of list) { const o = document.createElement('option'); o.value = a.name; o.textContent = a.name; if (a.name === w.action) o.selected = true; og.append(o); }
        sel.append(og);
      }
      body.append(sel); w._sel = sel;
    } else if (w.t !== 'ship' && w.t !== 'spacer') {
      const search = document.createElement('input');
      search.type = 'search'; search.placeholder = '🔍 Rechercher un champ…';
      search.style.cssText = 'width:100%;margin-bottom:6px';
      const sel = document.createElement('select');
      const opts = [];
      for (const f of FIELDS) {
        const o = document.createElement('option'); o.value = f.id;
        o.textContent = (f.long_label || f.label) + ' · ' + f.kind + (f.unit ? ' (' + f.unit + ')' : '');
        if (f.id === w.field) o.selected = true;
        sel.append(o); opts.push([o, ((f.long_label || f.label) + ' ' + f.id + ' ' + f.kind).toLowerCase()]);
      }
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        for (const [o, hay] of opts) o.hidden = !!q && !hay.includes(q);
      });
      if (w.t === 'toggle') {
        const none = document.createElement('option'); none.value = ''; none.textContent = '— état interne (aucun champ) —';
        if (!w.field) none.selected = true;
        sel.prepend(none);
      }
      body.append(search, sel); w._sel = sel;
    }
    if (w.t === 'toggle') {
      // Toggle : action ON + action OFF.
      const mkAsel = (title, val) => {
        const lab = document.createElement('div'); lab.style.cssText = 'color:var(--dim);font-size:12px;margin-top:8px';
        lab.textContent = title;
        const asel = document.createElement('select');
        const none = document.createElement('option'); none.value = ''; none.textContent = '— aucune —';
        if (!val) none.selected = true;
        asel.append(none);
        const cats = new Map();
        for (const a of GAME_ACTIONS) { if (!cats.has(a.category)) cats.set(a.category, []); cats.get(a.category).push(a); }
        for (const [cat, list] of cats) {
          const og = document.createElement('optgroup'); og.label = cat;
          for (const a of list) { const o = document.createElement('option'); o.value = a.name; o.textContent = a.name; if (a.name === val) o.selected = true; og.append(o); }
          asel.append(og);
        }
        body.append(lab, asel);
        return asel;
      };
      w._aselOn = mkAsel('Action ON (activation) :', w.action);
      w._aselOff = mkAsel('Action OFF (désactivation) :', w.action2);
    } else if (w.t !== 'button' && w.t !== 'spacer') {
      // Action optionnelle au clic, disponible pour tous les types de widgets.
      const lab = document.createElement('div'); lab.style.cssText = 'color:var(--dim);font-size:12px;margin-top:8px';
      lab.textContent = 'Action déclenchée au clic (optionnel) :';
      const asel = document.createElement('select');
      const none = document.createElement('option'); none.value = ''; none.textContent = '— aucune (widget purement indicatif) —';
      if (!w.action) none.selected = true;
      asel.append(none);
      const cats = new Map();
      for (const a of GAME_ACTIONS) { if (!cats.has(a.category)) cats.set(a.category, []); cats.get(a.category).push(a); }
      for (const [cat, list] of cats) {
        const og = document.createElement('optgroup'); og.label = cat;
        for (const a of list) { const o = document.createElement('option'); o.value = a.name; o.textContent = a.name; if (a.name === w.action) o.selected = true; og.append(o); }
        asel.append(og);
      }
      body.append(lab, asel); w._asel = asel;
    }
    const lab = document.createElement('input'); lab.type = 'text'; lab.placeholder = 'Libellé personnalisé (optionnel)';
    lab.value = w.label || '';
    body.append(lab); w._lab = lab;
  }, () => {
    if (w._sel) { if (w.t === 'button') w.action = w._sel.value; else w.field = w._sel.value; }
    if (w.t === 'toggle') {
      w.action = w._aselOn ? (w._aselOn.value || undefined) : w.action;
      w.action2 = w._aselOff ? (w._aselOff.value || undefined) : w.action2;
      delete w._aselOn; delete w._aselOff;
    }
    if (w._asel) { w.action = w._asel.value || undefined; delete w._asel; }
    w.label = w._lab?.value || undefined;
    delete w._sel; delete w._lab;
    renderWidgets(); saveLayout();
  });
}

function initEdit() {
  initPalette();
  $('editBtn').addEventListener('click', () => {
    EDIT = !EDIT;
    document.body.classList.toggle('editing', EDIT);
    $('editBtn').classList.toggle('on', EDIT);
    $('palette').style.display = EDIT ? 'block' : 'none';
    paintPages(); renderWidgets();
  });
  $('pg-add').addEventListener('click', () => {
    const name = window.prompt('Nom de la page :', 'Page ' + (layout().pages.length + 1));
    if (!name) return;
    layout().pages.push({ name, widgets: [] }); curPage = layout().pages.length - 1;
    paintPages(); renderWidgets(); saveLayout();
  });
  $('pg-ren').addEventListener('click', () => {
    const name = window.prompt('Nouveau nom :', layout().pages[curPage]?.name || '');
    if (!name) return;
    layout().pages[curPage].name = name; paintPages(); saveLayout();
  });
  $('pg-del').addEventListener('click', () => {
    const L = layout();
    if (L.pages.length <= 1) { window.alert('Il faut au moins une page.'); return; }
    if (!window.confirm('Supprimer la page « ' + L.pages[curPage].name + ' » et ses widgets ?')) return;
    L.pages.splice(curPage, 1); curPage = 0;
    paintPages(); renderWidgets(); saveLayout();
  });
}
initEdit();
</script></body></html>
"##;
