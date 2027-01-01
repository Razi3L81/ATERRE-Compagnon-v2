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
<meta name="theme-color" content="#111210">
<title>ATERRE Cockpit</title>
<style>
:root {
  /* Skin ATERRE (structure Citizen Telemetry, mfd/tones.ts), dérivé de l'accent ATERRE */
  --bg: #060708; --panel: #130505; --panel2: #1c0d0f; --panel-deep: #0a0303;
  --line: #4c1417; --line-soft: #2b2727;
  --ink: #e8e4da; --dim: #96958c; --accent: #ef4048; --accent-bright: #ff7b81;
  --ok: #34d399; --warn: #fbbf24; --bad: #ef4048;
  --cyan: #ef4048; --gold: #ff7b81; --ship: #f8a9ad;
  /* Verre des écrans (Frame.svelte) : mélanges noirs → rouge ATERRE */
  --deep: #0a0303; --glass: #130505; --glass2: #320d0f; --bar: #601a1d;
  --ink-font: Electrolize, Bahnschrift, "Segoe UI", sans-serif;
  --mono: Electrolize, Consolas, monospace;
}
/* Défs partagées des cadres SVG (Frame.svelte, porté) */
.svgdefs { position: absolute; width: 0; height: 0; }
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
html, body { height: 100%; }
body {
  margin: 0; background: radial-gradient(90% 70% at 50% 30%, #1a0e10, #060708 80%); color: var(--ink);
  font: 500 15px/1.45 var(--ink-font);
  overscroll-behavior: none; user-select: none; -webkit-user-select: none;
}
#app { max-width: 560px; margin: 0 auto; padding: 10px 12px calc(16px + env(safe-area-inset-bottom)); }
header { display: flex; align-items: baseline; gap: 8px; padding: 6px 2px 10px; }
header h1 { font-size: 15px; margin: 0; letter-spacing: .3em; text-transform: uppercase; color: var(--gold); }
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
.w.spacer { background: repeating-linear-gradient(135deg, #0a0303 0 10px, #130505 10px 20px); }

/* Page TRAJET : route en cours + courses, poussées par le PC (ex-Second écran) */
.route { display: flex; flex-direction: column; }
.route .rbody { flex: 1; display: flex; flex-direction: column; gap: 6px; margin-top: 6px; min-height: 0; overflow-y: auto; }
.route .rhead { display: flex; gap: 14px; align-items: baseline; border-bottom: 1px solid var(--line-soft); padding-bottom: 6px; }
.route .rcom { flex: 1; min-width: 0; }
.route .rcom b { font: 400 16px/1.2 var(--ink-font); text-transform: uppercase; letter-spacing: .05em; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.route .rcom small, .route .rprofit small, .route .rroi small { color: var(--dim); font-size: 10px; letter-spacing: .08em; text-transform: uppercase; display: block; }
.route .rprofit, .route .rroi { font: 700 17px/1.15 var(--mono); color: var(--ok); text-align: right; white-space: nowrap; }
.route .rroi { color: var(--accent-bright); }
.route .rstop { display: flex; gap: 10px; align-items: center; padding: 5px 8px; border: 1px solid var(--line-soft); border-radius: 4px; background: rgba(0,0,0,.22); }
.route .rstop.now { border-color: var(--accent); background: rgba(239,64,72,.09); }
.route .rstop.past { opacity: .45; }
.route .rnum { flex: none; width: 20px; height: 20px; border-radius: 50%; border: 1px solid var(--line); display: flex; align-items: center; justify-content: center; font: 700 11px var(--mono); color: var(--dim); }
.route .rstop.arrived .rnum { border-color: var(--ok); color: var(--ok); }
.route .rinfo { flex: 1; min-width: 0; }
.route .rinfo b { font: 400 14px/1.2 var(--ink-font); display: block; }
.route .rinfo small { color: var(--dim); font-size: 11px; display: block; }
.route .racts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
.route .ract { font: 600 10px/1 var(--ink-font); color: var(--accent-bright); border: 1px solid var(--line); border-radius: 4px; padding: 2px 5px; letter-spacing: .04em; }
.route .rcheck { flex: none; color: var(--ok); font: 700 14px var(--ink-font); }
.route .rruns { color: var(--dim); font: 400 11px/1.4 var(--ink-font); border-top: 1px solid var(--line-soft); padding-top: 5px; }
.route .rruns b { color: var(--ink); font-family: var(--mono); }
.route .rnone { color: var(--dim); padding: 12px 4px; }
.route .rnone small { display: block; margin-top: 3px; opacity: .7; }
/* Tuile = cadre ATERRE (structure Citizen Telemetry, Frame.svelte « sc ») : le cadre est un SVG
   injecté par widget (addFrame) — coins chanfreinés TL/BR, équerres TR/BL, verrière en haut des écrans. */
.w { position: relative; padding: 10px 12px; min-width: 0; }
.w > *:not(.wframe) { position: relative; z-index: 2; }
.wframe { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0; overflow: visible; }
.wframe path { vector-effect: non-scaling-stroke; }
.wframe .fedge { fill: none; stroke: rgba(239,64,72,.46); stroke-width: 1.3; }
.wframe .fedge-on { stroke: var(--accent-bright); stroke-width: 1.8; }
.wframe .fcorners { fill: none; stroke: var(--accent); stroke-width: 1.5; opacity: .6; }
.w .lbl { color: var(--dim); font: 400 11px/1.25 var(--ink-font);
  text-transform: uppercase; letter-spacing: .03em; }
.w .val { color: var(--ink); font: 700 20px/1.15 var(--mono);
  font-variant-numeric: tabular-nums; margin-top: 2px; }
.w .val small { font: 400 12px/1.2 var(--mono); color: var(--dim); }
.w .lbl { color: var(--dim); font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
.w .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
.w .val small { font-size: 12px; color: var(--dim); font-weight: 500; }
/* Barre segmentée façon voyants de pupitre */
.w .bar { height: 9px; border: 1px solid var(--line); border-radius: 3px; background: rgba(0,0,0,.35); margin-top: 7px; overflow: hidden; }
.w .bar i { display: block; height: 100%; width: 0; background-color: var(--ok); border-radius: 2px;
  background-image: repeating-linear-gradient(90deg, rgba(17,18,16,.9) 0 2px, transparent 2px 9px);
  transition: width .3s; }
.w .bar i.warn { background-color: var(--warn); } .w .bar i.crit { background-color: var(--bad); }
/* Bouton = face « key » du skin ATERRE : icône + gros libellé crème, cadre réel par addFrame */
.w.isbtn { padding: 0; }
.btn {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  width: 100%; height: 100%; min-height: 0; padding: 8px;
  background: transparent; border: 0; border-radius: 0;
  color: var(--ink); font: 400 14px/1.2 var(--ink-font);
  letter-spacing: .03em; text-transform: uppercase;
  text-align: center; cursor: pointer; position: relative;
}
.btn svg { width: 20px; height: 20px; stroke: var(--dim); fill: none;
  stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.btn:active { color: var(--accent-bright); }
.btn:active svg { color: var(--accent-bright); filter: drop-shadow(0 0 4px rgba(240,215,162,.65)); }
.btn small { display: block; color: var(--dim); font: 400 10px/1.2 var(--ink-font); letter-spacing: 0; }
.btn.busy { color: var(--accent-bright); }
.btn.err { color: var(--bad); }
h3.sec { margin: 14px 2px 8px; font-size: 12px; color: var(--dim); text-transform: uppercase; letter-spacing: .1em; }
#tabs { position: fixed; bottom: 0; left: 0; right: 0; display: flex; background: var(--panel);
  border-top: 1px solid var(--line); padding-bottom: env(safe-area-inset-bottom); z-index: 30; }
#tabs button { flex: 1; padding: 12px 2px; background: none; border: 0; color: var(--dim); font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
#tabs button.on { color: var(--accent); }
#tabs button.ntab { color: var(--cyan); }
.page { display: none; } .page.on { display: block; }
/* ------- éditeur ------- */
body.editing .w { touch-action: none; background: rgba(239,64,72,.07); }
body.editing .w .wframe { opacity: .35; }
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
/* Voyant façon Citizen Telemetry : lampe ronde, cerclage chromé */
.lampdot { width: 18px; height: 18px; border-radius: 50%; display: inline-block;
  background: radial-gradient(circle at 40% 35%, #4a4b43, #24251f 70%);
  box-shadow: 0 0 0 2px var(--line), 0 0 0 3px #000, inset 0 1px 2px #000a; }
.lampdot.on { background: radial-gradient(circle at 40% 35%, #fff, var(--accent-bright) 50%);
  box-shadow: 0 0 0 2px var(--line), 0 0 0 3px #000, 0 0 10px var(--accent-bright); }
/* Anneau boucliers : diagramme exact de Citizen Telemetry (ShieldDiagram.svelte) */
.ring { display: flex; flex-direction: column; }
.ring svg { width: 100%; flex: 1; min-height: 0; display: block; overflow: visible; }
.ring circle { fill: none; stroke-width: 9; stroke-linecap: butt; transition: stroke .3s ease; }
.ring .arc-track { stroke: #2b2c27; }
.ring .arcv { stroke: var(--accent); }
.ring .arcv.tone-good, .ring .fval.tone-good, .ring .gval.tone-good { stroke: var(--ok); fill: var(--ok); }
.ring .arcv.tone-caution, .ring .fval.tone-caution, .ring .gval.tone-caution { stroke: var(--warn); fill: var(--warn); }
.ring .arcv.tone-danger, .ring .fval.tone-danger, .ring .gval.tone-danger { stroke: var(--bad); fill: var(--bad); }
.ring .fval, .ring .gval { stroke: none; }
.ring text { font-family: var(--ink-font); text-anchor: middle; }
.ring .fnum, .ring .glbl { fill: var(--dim); font-size: 8px; font-weight: 600; letter-spacing: .08em; }
.ring .fval { font-size: 12px; font-weight: 700; }
.ring .fval.tone-none { fill: var(--dim); }
.ring .gval { font-size: 15px; font-weight: 700; fill: var(--accent-bright); }
.ring .glbl { fill: var(--dim); }
.ring .ship { fill: var(--glass2); stroke: var(--accent); stroke-width: 1.5; stroke-linejoin: round; }
.ring .ship.tone-caution { stroke: var(--warn); fill: #33151a; }
.ring .ship.tone-danger { stroke: var(--bad); fill: #320f12; }
/* Interrupteur à bascule Citizen Telemetry (skin-sc .slide) : petit switch chanfreiné à droite */
.toggle { position: relative; }
.toggle .slide { position: absolute; right: 10px; bottom: 10px; width: 40px; height: 18px;
  border: 1px solid rgba(150,149,140,.55); background: var(--deep); border-radius: 6px 0; }
.toggle .slide span { position: absolute; top: 2px; bottom: 2px; left: 2px; width: 46%;
  background: var(--dim); opacity: .55; border-radius: 5px 0; transition: left .15s, right .15s, background .15s, opacity .15s; }
.toggle.light-on .slide { border-color: var(--accent-bright); background: #200c0e; }
.toggle.light-on .slide span { left: auto; right: 2px; background: var(--ink); opacity: 1; box-shadow: 0 0 9px var(--accent-bright); }
.toggle .tstate { font: 400 14px/1.2 var(--ink-font); color: var(--dim);
  letter-spacing: .03em; display: block; margin-top: 3px; text-transform: uppercase; }
.toggle.light-on .tstate { color: var(--accent-bright); }
/* Widget interactif (action attribuée) : badge + flash SUR LE CADRE (Frame.svelte : sent / failed) */
.w.act { cursor: pointer; }
.act-badge { position: absolute; top: -10px; left: 10px; background: var(--panel-deep); border: 1px solid var(--line);
  color: var(--accent); border-radius: 8px; padding: 1px 6px; font-size: 11px; z-index: 4; }
.w.flash-ok .wframe .fedge { stroke: var(--ok); stroke-width: 1.8; filter: brightness(1.5) drop-shadow(0 0 4px var(--ok)); }
.w.flash-err .wframe .fedge { stroke: var(--bad); filter: drop-shadow(0 0 2px var(--bad)) drop-shadow(0 0 4px var(--bad)); }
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
<!-- Défs partagées des cadres du skin ATERRE -->
<svg class="svgdefs" aria-hidden="true"><defs>
  <linearGradient id="fbar" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#601a1d" stop-opacity=".46"/><stop offset="1" stop-color="#601a1d" stop-opacity=".12"/>
  </linearGradient>
  <radialGradient id="fglass" cx=".5" cy=".42" r=".8">
    <stop offset="0" stop-color="#320d0f"/><stop offset="1" stop-color="#130505"/>
  </radialGradient>
  <linearGradient id="fshine" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#ef4048" stop-opacity=".15"/><stop offset=".2" stop-color="#ef4048"/>
    <stop offset=".62" stop-color="#ef4048" stop-opacity=".45"/><stop offset=".64" stop-color="#e8e4da"/>
    <stop offset=".84" stop-color="#e8e4da"/><stop offset=".86" stop-color="#ef4048" stop-opacity=".45"/>
    <stop offset="1" stop-color="#ef4048" stop-opacity=".15"/>
  </linearGradient>
  <pattern id="fscan" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 .5H3" stroke="#000" stroke-opacity=".2"/></pattern>
</defs></svg>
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
let APPDATA = null; // trajet en cours + stats de courses (poussés par le PC via le hub)

/* ---------- layout par défaut (utilisé si aucun layout stocké sur le hub) ---------- */
const DEFAULT_LAYOUT = { pages: [
  { name: 'Vol', widgets: [
    { t: 'ring', size: 2, label: 'Boucliers' },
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
    { t: 'button', action: 'v_flightready', action2: 'v_power_toggle', label: 'Prêt au vol' },
    { t: 'button', action: 'v_light_amplification_toggle', label: 'Ampli. lum.' },
  ]},
  { name: 'Trajet', widgets: [
    { t: 'route', size: 3, h: 3 },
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
  loadAppData(); window.setInterval(loadAppData, 8000);
}

/* Appairage automatique quand l'URL contient ?code=XXXXXX (QR code du hub) :
   on scanne, ça se connecte tout seul — la saisie manuelle reste pour les écrans déjà connus. */
(() => {
  const q = new URLSearchParams(location.search);
  let c = (q.get('code') || '').replace(/\D/g, '');
  if (!c && location.hash.length > 1) c = location.hash.slice(1).replace(/\D/g, '');
  if (/^\d{6}$/.test(c)) { $('code').value = c; $('pair').requestSubmit(); }
})();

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
  for (const p of L.pages) {
    for (const w of p.widgets) { delete w.x; delete w.y; }
    migrateWidgets(p);
  }
  return L;
}
/* Migration : toggles à UNE action (le jeu bascule l'état lui-même), actions legacy corrigées. */
function migrateWidgets(p) {
  for (const w of p.widgets) {
    if (w.t === 'toggle') {
      if (w.action === 'v_power_set_shields_on' || w.action === 'v_power_set_shields_off') w.action = 'v_power_toggle_shields';
      if (!w.action && w.action2) w.action = w.action2;
      delete w.action2;
    }
    if (w.t === 'button' && w.action === 'v_flightready' && !w.action2) w.action2 = 'v_power_toggle';
  }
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
  d.style.gridRow = 'span ' + (w.h || ((w.t === 'gauge' || w.t === 'ship' || w.t === 'graph' || w.t === 'ring') ? 2 : 1));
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
        if (box.childElementCount !== max) { box.innerHTML = ''; for (let i = 0; i < max; i++) { const p = document.createElement('i'); p.style.cssText = 'flex:1;height:16px;border-radius:2px'; box.append(p); } }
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
        ctx.strokeStyle = '#2e2f20';
        ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
        ctx.globalAlpha = 1; ctx.strokeStyle = '#d8b36a'; ctx.lineWidth = 2; ctx.beginPath();
        samples.forEach((s, i) => {
          const x = i / (samples.length - 1) * (W - 4) + 2;
          const y = H - 6 - (s - min) / rng * (H - 12);
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        });
        ctx.stroke(); ctx.lineWidth = 1;
      };
      break;
    }
    case 'ring': {
      // Diagramme boucliers — port exact de ShieldDiagram.svelte (Citizen Telemetry) :
      // 4 arcs centrés (1 en haut), qui se vident vers leur milieu, n° de face + %, GLOBAL sous le vaisseau.
      const CX = 110, CY = 95, R = 58, LR = 82, SEG = 90, GAP = 8, SPAN = SEG - GAP;
      const KEYS = ['shield_front', 'shield_right', 'shield_back', 'shield_left'];
      d.classList.add('ring');
      let svg = '<svg viewBox="0 0 220 190">';
      for (let i = 0; i < 4; i++) {
        const mid = i * SEG;
        svg += '<circle class="arc-track" cx="' + CX + '" cy="' + CY + '" r="' + R + '" pathLength="360" stroke-dasharray="' + SPAN + ' 360" transform="rotate(' + (mid - SPAN / 2 - 90) + ' ' + CX + ' ' + CY + ')"/>';
        svg += '<circle class="arcv" data-i="' + i + '" cx="' + CX + '" cy="' + CY + '" r="' + R + '" pathLength="360" stroke-dasharray="0 360"/>';
        const rad = ((mid - 90) * Math.PI) / 180;
        const px = (CX + LR * Math.cos(rad)).toFixed(1), py = (CY + LR * Math.sin(rad)).toFixed(1);
        svg += '<text class="fnum" x="' + px + '" y="' + (py - 5) + '">' + (i + 1) + '</text>';
        svg += '<text class="fval" data-i="' + i + '" x="' + px + '" y="' + (Number(py) + 8) + '">—</text>';
      }
      svg += '<path class="ship" d="M110 58 117 74 128 80 124 96 110 91 96 96 92 80 103 74Z"/>';
      svg += '<text class="gval" x="110" y="125">—</text><text class="glbl" x="110" y="136">GLOBAL</text></svg>';
      d.innerHTML = '<div class="lbl"></div>' + svg;
      d.querySelector('.lbl').textContent = w.label || 'Boucliers';
      update = (v) => {
        let sum = 0, n = 0;
        const pcOf = (f) => (f?.frac != null ? Math.round(Math.max(0, Math.min(1, f.frac)) * 100) : null);
        for (let i = 0; i < 4; i++) {
          const pc = pcOf(v[KEYS[i]]);
          const mid = i * SEG;
          const span = pc == null ? 0 : SPAN * pc / 100;
          const arc = d.querySelector('.arcv[data-i="' + i + '"]');
          const lbl = d.querySelector('.fval[data-i="' + i + '"]');
          const tone = pc == null ? 'none' : pc >= 60 ? 'good' : pc >= 30 ? 'caution' : 'danger';
          if (arc) {
            arc.setAttribute('stroke-dasharray', span + ' 360');
            arc.setAttribute('transform', 'rotate(' + (mid - span / 2 - 90) + ' ' + CX + ' ' + CY + ')');
            arc.setAttribute('class', 'arcv tone-' + tone);
          }
          if (lbl) { lbl.textContent = pc == null ? '—' : pc + '%'; lbl.setAttribute('class', 'fval tone-' + tone); }
          if (pc != null) { sum += pc; n++; }
        }
        const g = d.querySelector('.gval');
        if (g) {
          g.textContent = n ? Math.round(sum / n) + '%' : '—';
          g.setAttribute('class', 'gval ' + (n ? (sum / n >= 60 ? 'tone-good' : sum / n >= 30 ? 'tone-caution' : 'tone-danger') : 'tone-none'));
        }
        const ship = d.querySelector('.ship');
        if (ship) {
          const hull = v.hull?.frac != null ? v.hull.frac * 100 : null;
          ship.setAttribute('class', 'ship' + (hull == null ? '' : hull >= 60 ? '' : hull >= 30 ? ' tone-caution' : ' tone-danger'));
        }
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
      // Levier à bascule Citizen Telemetry (ToggleFace.svelte) : bat-manette à ressort,
      // pointe lumineuse quand ON. UNE action, envoyée à chaque appui (le jeu bascule l'état).
      d.classList.add('toggle');
      d.innerHTML = '<div class="lbl"></div><span class="tstate">OFF</span><span class="slide"><span></span></span>';
      const labelFn = d.querySelector('.lbl'), tstate = d.querySelector('.tstate');
      labelFn.textContent = w.label || 'Toggle';
      let tst = false;
      const paint = () => { d.classList.toggle('light-on', tst); tstate.textContent = tst ? 'ON' : 'OFF'; };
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
        paint();
      };
      d._getToggle = () => tst;
      d._setToggle = (x) => { tst = !!x; paint(); };
      break;
    }
    case 'route': {
      // Page TRAJET : route en cours + stats de courses, poussées par le PC (POST interne du hub).
      d.classList.add('route');
      d.innerHTML = '<div class="lbl"></div><div class="rbody"></div><div class="rruns"></div>';
      d.querySelector('.lbl').textContent = w.label || 'Trajet';
      const foot = d.querySelector('.rruns');
      update = (a) => {
        if (!a || !('route' in a)) return; // les appels télémétrie ne nous concernent pas
        const body = d.querySelector('.rbody');
        if (!body) return;
        const r = a.route, runs = a.runs || {};
        const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
        if (!r || !r.stops || !r.stops.length) {
          body.innerHTML = '<div class="rnone">Aucun trajet en cours.<small>Pose une route dans l\'onglet Trajet du PC.</small></div>';
          foot.textContent = '';
          return;
        }
        const stops = r.stops.map((s, i) => {
          const cls = i < r.idx ? ' past' : (i === r.idx ? (r.arrived ? ' now arrived' : ' now') : '');
          const acts = (s.actions || []).map((x) => '<span class="ract">' + esc(x) + '</span>').join('');
          return '<div class="rstop' + cls + '"><span class="rnum">' + (i + 1) + '</span><div class="rinfo"><b>' + esc(s.name) + '</b>' +
            (s.alt && s.alt.length ? '<small>' + s.alt.map(esc).join(' · ') + '</small>' : '') +
            (acts ? '<span class="racts">' + acts + '</span>' : '') + '</div>' +
            (i < r.idx ? '<span class="rcheck">✓</span>' : '') + '</div>';
        }).join('');
        body.innerHTML =
          '<div class="rhead"><div class="rcom"><b>' + esc(r.commodity) + '</b><small>' + r.stops.length + ' arrêts</small></div>' +
          (r.profit != null ? '<div class="rprofit">' + Math.round(r.profit).toLocaleString('fr-FR') + '<small>aUEC / course</small></div>' : '') +
          (r.roi != null ? '<div class="rroi">' + Math.round(r.roi) + '%<small>ROI</small></div>' : '') + '</div>' +
          stops;
        foot.innerHTML = 'Courses — jour : <b>' + (runs.today ?? '—') + '</b> · semaine : <b>' + (runs.week ?? '—') + '</b> · total : <b>' + (runs.count ?? '—') + '</b>';
      };
      update(APPDATA);
      break;
    }
    case 'spacer': {
      d.classList.add('spacer');
      break;
    }
    case 'button': {
      // Le bouton EST la face de la tuile (isbtn) : la face industrial reste, le bouton la remplit.
      d.classList.add('isbtn');
      d.style.padding = '0'; d.style.display = 'flex';
      const b = mkBtn({ action: w.action, action2: w.action2, label: w.label || w.action });
      b.style.flex = '1'; b.style.minHeight = '0';
      d.append(b);
      break;
    }
    default: { d.innerHTML = '<div class="lbl">?</div>'; }
  }
  d.dataset.wtype = w.t;
  // Action optionnelle sur N'IMPORTE quel widget (jauge, valeur, lampe, graphe…) :
  // un appui déclenche l'action du jeu via le SDK (badge ⚡ = widget interactif).
  if (w.t === 'toggle' && w.action) {
    d.classList.add('act');
    const badge = document.createElement('span');
    badge.className = 'act-badge'; badge.textContent = '⚡';
    d.append(badge);
    d.addEventListener('click', () => {
      if (EDIT || d._dragged) return;
      // Une seule action à chaque appui — le jeu bascule l'état lui-même.
      if (!w.field && d._setToggle) d._setToggle(!d._getToggle());
      fireAction(w.action, d);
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
  // Cadre du skin ATERRE (porté de Citizen Telemetry) : dessiné une fois la tuile mesurée par la grille.
  grid.querySelectorAll('.w').forEach((d) => addFrame(d));
  // premier rendu avec les dernières valeurs connues
  if (lastSnapshot) grid.querySelectorAll('.w').forEach((d) => d._update(lastSnapshot.values || {}));
}

/* ---------- cadre du skin ATERRE (port de Frame.svelte « sc ») ----------
   Coins chanfreinés en haut à gauche / bas à droite, équerres en haut à droite / bas à gauche,
   face « key » (barres de verre) ou « glass » (écran + ligne de brillance), remplissage une fois. */
function addFrame(d) {
  const W = d.clientWidth, H = d.clientHeight;
  if (!W || !H) return;
  const small = Math.min(W, H);
  const c = Math.max(6, Math.min(16, small * .13));
  const glass = !['button', 'toggle'].includes(d.dataset.wtype);
  const cut = 'M' + c + ' 0.75 H' + (W - 0.75) + ' V' + (H - c - 0.75) + ' L' + (W - c - 0.75) + ' ' + (H - 0.75) + ' H0.75 V' + (c + 0.75) + ' Z';
  const corner = small > 62
    ? '<path class="fcorners" d="M' + (W - 15) + ' 5.5 H' + (W - 5.5) + ' V15 M5.5 ' + (H - 15) + ' V' + (H - 5.5) + ' H15"/>' : '';
  const face = glass
    ? '<path d="' + cut + '" fill="url(#fglass)"/><path d="M' + (c + 2) + ' 1.8 H' + (W - 2) + '" stroke="url(#fshine)" stroke-width="2.2" fill="none"/>'
    : '<path d="' + cut + '" fill="url(#fbar)"/>';
  d.insertAdjacentHTML('afterbegin',
    '<svg class="wframe" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
    '<path d="' + cut + '" fill="var(--deep)"/>' + face +
    '<path d="' + cut + '" fill="url(#fscan)" opacity=".55"/>' +
    '<path class="fedge" d="' + cut + '"/>' + corner + '</svg>');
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

/* Icônes SVG des boutons : mappées par mots-clés de l'action/du libellé (façon Citizen Telemetry) */
const ICON_DEFS = [
  [/eject|éject/i, '<path d="M12 19V6M7 11l5-5 5 5"/><path d="M5 21h14"/>'],
  [/vtol/i, '<path d="M12 3v18M6 9l6-6 6 6M6 15l6 6 6-6"/>'],
  [/light|lumi|lampe|amplif/i, '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.6 4.6l2 2M17.4 17.4l2 2M19.4 4.6l-2 2M6.6 17.4l-2 2"/>'],
  [/lock|verrou/i, '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0"/>'],
  [/door|porte/i, '<rect x="6" y="3" width="12" height="18" rx="1"/><circle cx="14.5" cy="12" r="1"/>'],
  [/train|atterr/i, '<circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'],
  [/shield|bouclier/i, '<path d="M12 3l7 3v6c0 4.2-3 7.4-7 9-4-1.6-7-4.8-7-9V6l7-3z"/>'],
  [/weapon|arme|missile|misl|gun/i, '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'],
  [/power|énergie|energie|boost/i, '<path d="M13 2L5 13h6l-1 9 8-11h-6l1-9z"/>'],
  [/ready|prêt|pret|flight/i, '<path d="M4 12.5l5 5L20 6.5"/>'],
];
function iconFor(s) {
  const t = String(s || '');
  for (const [re, body] of ICON_DEFS) if (re.test(t)) return '<svg viewBox="0 0 24 24">' + body + '</svg>';
  return '';
}

function mkBtn(a) {
  const b = document.createElement('button');
  b.className = 'btn';
  const ic = iconFor(a.label || a.action);
  b.innerHTML = ic + '<span>' + a.label + '</span>' + (a.hint ? '<small>' + a.hint + '</small>' : '');
  let st = false; // bouton à 2 temps : 1er appui → action, 2e appui → action2 (ex : allumer / éteindre)
  b.addEventListener('click', async () => {
    if (b.classList.contains('busy')) return;
    const act = a.action2 ? (st ? a.action2 : a.action) : a.action;
    if (!act) return;
    const tile = b.closest('.w') || b;
    b.classList.add('busy');
    st = !st;
    try {
      const r = await fetch('/action', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: token, action: act }) });
      const j = await r.json();
      if (!j.ok) {
        st = !st;
        tile.classList.add('flash-err'); b.classList.add('err'); b.title = j.error || 'refusé';
        setTimeout(() => { tile.classList.remove('flash-err'); b.classList.remove('busy', 'err'); }, 1500); return;
      }
      tile.classList.add('flash-ok');
      setTimeout(() => { tile.classList.remove('flash-ok'); b.classList.remove('busy'); }, 900);
    } catch {
      st = !st; tile.classList.add('flash-err'); b.classList.add('err');
      setTimeout(() => { tile.classList.remove('flash-err'); b.classList.remove('busy', 'err'); }, 1500);
    }
  });
  return b;
}

function loadGameActions() {
  fetch('/actions?t=' + encodeURIComponent(token)).then(r => r.json()).then((l) => { if (Array.isArray(l)) GAME_ACTIONS = l; }).catch(() => undefined);
}
function loadFields() {
  fetch('/fields?t=' + encodeURIComponent(token)).then(r => r.json()).then((l) => { if (Array.isArray(l)) FIELDS = l; }).catch(() => undefined);
}

/* Données métier : trajet en cours + courses (le PC pousse via le hub, toutes les 10 s). */
async function loadAppData() {
  try {
    const r = await fetch('/appdata');
    const j = await r.json();
    APPDATA = j.data || null;
    document.querySelectorAll('.w[data-wtype="route"]').forEach((d) => d._update && d._update(APPDATA));
  } catch { /* hub injoignable : on réessaiera */ }
}

/* ---------- éditeur ---------- */
const PALETTE = [
  { t: 'ring', label: '◌ Anneau boucliers' },
  { t: 'route', label: '☑ Trajet' },
  { t: 'gauge', label: '⏱ Jauge' }, { t: 'bar', label: '▬ Barre' }, { t: 'value', label: '123 Valeur' },
  { t: 'pip', label: '▮▮ Pips' }, { t: 'lamp', label: '● Lampe' }, { t: 'graph', label: '📈 Graphe' },
  { t: 'ship', label: '✈ Vaisseau' }, { t: 'toggle', label: '⏻ Interrupteur' }, { t: 'button', label: '⬒ Bouton' },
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
    : t === 'toggle' ? { t, action: 'v_power_toggle_shields', label: 'Toggle' }
    : t === 'route' ? { t, size: 3, h: 3 }
    : t === 'spacer' ? { t, size: 1 }
    : { t, field: defaultFieldFor(t), size: 1 };
  if (t === 'ship' || t === 'graph' || t === 'ring') w.size = 2;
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
    } else if (w.t !== 'ship' && w.t !== 'ring' && w.t !== 'route' && w.t !== 'spacer') {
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
    if (w.t === 'toggle') {
      // Toggle : UNE seule action, envoyée à chaque appui (c'est le jeu qui bascule l'état) ;
      // l'état visuel ON/OFF vient du champ relié s'il y en a un, sinon d'une bascule interne.
      w._aselOn = mkAsel('Action (à chaque appui) :', w.action);
    } else if (w.t === 'button') {
      // Bouton à 2 temps : action au 1er appui, action2 optionnelle au 2e (ex : allumer / éteindre).
      w._asel2 = mkAsel('2ᵉ appui (optionnel — ex : éteindre) :', w.action2);
    } else if (w.t !== 'spacer') {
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
      delete w.action2; // un toggle n'a plus qu'une seule action
      delete w._aselOn;
    }
    if (w._asel2) { w.action2 = w._asel2.value || undefined; delete w._asel2; }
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
