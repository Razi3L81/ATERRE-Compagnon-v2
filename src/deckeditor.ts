/* Éditeur du tableau de bord mobile (clé en main) — v4 « tuiles en séquence ».
   Approche radicalement différente des v1-v3 (coordonnées absolues) qui causaient
   positions incohérentes et placements impossibles :

   - PAS de coordonnées : les tuiles sont une SÉQUENCE qui remplit la grille
     automatiquement, dans l'ordre. La grille tasse toujours correctement :
     trous et dispositions en diagonale sont structurellement impossibles,
     sur PC comme sur mobile (même moteur de grille).
   - Déplacer = changer l'ordre (glisser une tuile devant une autre, avec un
     simple liseré d'insertion — le layout ne bouge qu'au relâchement).
   - Taille = largeur (1-3 colonnes) × hauteur (1-3 lignes), fixées dans les
     réglages — comme les petites/grandes tuiles de Windows Phone.
   - Hors édition, un clic sur une tuile ouvre ses réglages ; en édition,
     glisser/déplacer/supprimer.

   Schéma partagé avec le mobile (mobile_page.rs) — les anciennes clés x/y
   sont supprimées au chargement :
   { device: {w,h}, pages: [{ name, widgets: [{ t, field?, action?, action2?, label?, size?, h? }] }] } */

import { lastTelemetry, Tel, type TelFieldMeta, type TelSnapshot } from './telemetry';
import { clear, h } from './util';
import { loadHubLayout, saveHubLayout } from './hub';

interface Widget { t: string; field?: string; action?: string; action2?: string; label?: string; size?: number; h?: number }
interface DeckPage { name: string; widgets: Widget[] }
interface DeckLayout { device?: { w: number; h: number }; pages: DeckPage[] }

/* Métriques partagées PC/mobile */
const GAP = 8, ROW_H = 96, NCOLS = 3;
/* Préréglages d'appareils pour l'aperçu (largeur x hauteur logiques, stockés dans le layout). */
const DEVICE_PRESETS: { name: string; w: number; h: number }[] = [
  { name: 'iPhone (390×844)', w: 390, h: 844 },
  { name: 'iPhone Pro Max (430×932)', w: 430, h: 932 },
  { name: 'Android classique (360×800)', w: 360, h: 800 },
  { name: 'Android grand (412×915)', w: 412, h: 915 },
  { name: 'iPad (820×1180)', w: 820, h: 1180 },
  { name: 'iPad Pro (1024×1366)', w: 1024, h: 1366 },
];
let DEVICE_W = 390;
const wSize = (w: Widget) => Math.min(NCOLS, Math.max(1, w.size || 1));
const wRows = (w: Widget) => Math.min(3, Math.max(1, w.h || (w.t === 'route' ? 3 : ((w.t === 'gauge' || w.t === 'ship' || w.t === 'graph' || w.t === 'ring') ? 2 : 1))));

const WIDGET_TYPES: { t: string; label: string }[] = [
  { t: 'gauge', label: '🎯 Jauge' }, { t: 'bar', label: '▬ Barre' }, { t: 'value', label: '123 Valeur' },
  { t: 'pip', label: '⠿ Pips' }, { t: 'lamp', label: '💡 Lampe' }, { t: 'graph', label: '📈 Graphe' },
  { t: 'ship', label: '🚀 Vaisseau (boucliers)' }, { t: 'ring', label: '◌ Anneau boucliers' }, { t: 'toggle', label: '⏻ Toggle (ON/OFF)' }, { t: 'button', label: '🔘 Bouton' },
  { t: 'route', label: '☑ Trajet (PC → mobile)' },
  { t: 'spacer', label: '␣ Tuile vide (calage)' },
];

const DEFAULT_LAYOUT: DeckLayout = { pages: [
  { name: 'Vol', widgets: [
    { t: 'ring', label: 'Boucliers', size: 2 },
    { t: 'gauge', field: 'hull' },
    { t: 'gauge', field: 'h2_fuel' },
    { t: 'gauge', field: 'qt_fuel' },
    { t: 'value', field: 'speed', size: 1 },
    { t: 'value', field: 'qt_eta' },
    { t: 'graph', field: 'speed', size: 3 },
    { t: 'button', action: 'v_toggle_landing_system', label: 'Train' },
    { t: 'button', action: 'v_lights', label: 'Lumières' },
    { t: 'button', action: 'v_toggle_all_doors', label: 'Portes' },
    { t: 'button', action: 'v_flightready', action2: 'v_power_toggle', label: 'Prêt au vol' },
  ]},
  { name: 'Trajet', widgets: [
    { t: 'route', size: 3, h: 3 },
  ]},
  { name: 'Puissance', widgets: [
    { t: 'pip', field: 'pwr_weapons' }, { t: 'pip', field: 'pwr_shields' }, { t: 'pip', field: 'pwr_engines' },
    { t: 'value', field: 'pwr_all' },
    { t: 'lamp', field: 'ann_shld' }, { t: 'lamp', field: 'ann_misl' }, { t: 'lamp', field: 'ann_pwr' }, { t: 'lamp', field: 'ann_cool' },
    { t: 'graph', field: 'main_ms', size: 3 },
  ]},
  { name: 'Armes', widgets: [
    { t: 'value', field: 'wpn_ready_count' }, { t: 'value', field: 'wpn_total_count' }, { t: 'value', field: 'wpn_decoys' },
    { t: 'gauge', field: 'hull' },
    { t: 'value', field: 'qt_state' }, { t: 'value', field: 'qt_dest', size: 2 },
    { t: 'value', field: 'qt_dist' }, { t: 'value', field: 'qt_eta' },
    { t: 'toggle', action: 'v_power_toggle_shields', label: 'Boucliers' },
  ]},
]};

/* Normalisation : supprime les anciennes coordonnées x/y (approche abandonnée),
   borne les tailles. La disposition = l'ordre du tableau, point. */
const norm = (l: unknown): DeckLayout => {
  const j = l as DeckLayout | null;
  const out: DeckLayout = j?.pages?.length
    ? { device: j.device, pages: j.pages.map((p) => ({ name: p.name || 'Page', widgets: (p.widgets || []).map((w) => {
        const { x: _x, y: _y, ...rest } = w as Widget & { x?: number; y?: number };
        void _x; void _y;
        return migrateWidget(rest as Widget);
      }) })) }
    : JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
  if (!out.device || !out.device.w || !out.device.h) out.device = { w: 390, h: 844 };
  return out;
};

/* Migration : toggles à UNE action (le jeu bascule l'état lui-même), actions legacy corrigées. */
function migrateWidget(w: Widget): Widget {
  if (w.t === 'toggle') {
    if (w.action === 'v_power_set_shields_on' || w.action === 'v_power_set_shields_off') w.action = 'v_power_toggle_shields';
    if (!w.action && w.action2) w.action = w.action2;
    delete w.action2;
  }
  if (w.t === 'button' && w.action === 'v_flightready' && !w.action2) w.action2 = 'v_power_toggle';
  return w;
}

/* Déclenchement d'une action de cockpit depuis l'aperçu PC (comme sur le téléphone) : via le SDK. */
async function fireWidgetAction(w: Widget, el: HTMLElement): Promise<void> {
  const flash = (ok: boolean) => {
    el.classList.add(ok ? 'flash-ok' : 'flash-err');
    window.setTimeout(() => el.classList.remove('flash-ok', 'flash-err'), ok ? 900 : 1500);
  };
  let act: string | undefined;
  if (w.t === 'toggle') {
    act = w.action || (w as Widget & { action2?: string }).action2; // UNE action, à chaque appui
    if ((el as any)._setToggle) (el as any)._setToggle(!((el as any)._getToggle ? (el as any)._getToggle() : false));
  } else if (w.t === 'button') {
    const st = !!(el as any)._bstate; // bouton à 2 temps : action puis action2
    act = (w as Widget & { action2?: string }).action2 ? (st ? (w as Widget & { action2?: string }).action2 : w.action) : w.action;
    (el as any)._bstate = !st;
  } else act = w.action;
  if (!act) return;
  try { await Tel.trigger(act); flash(true); }
  catch {
    if (w.t === 'button') (el as any)._bstate = !((el as any)._bstate);
    else if (w.t === 'toggle' && (el as any)._setToggle && (el as any)._getToggle) (el as any)._setToggle(!(el as any)._getToggle());
    flash(false);
  }
}

/* ------------------------------- styles ------------------------------- */
function injectStyles() {
  if (document.getElementById('deckcss')) return;
  const st = document.createElement('style');
  st.id = 'deckcss';
  st.textContent = `
#deck { position: fixed; inset: 0; background: #060708; color: #e8e4da; z-index: 90; display: flex; flex-direction: column;
  font: 500 14px/1.45 system-ui, 'Segoe UI', sans-serif; }
#deck .bar { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: #130505; border-bottom: 1px solid #2b2727; }
#deck .bar h2 { margin: 0; font-size: 14px; letter-spacing: .1em; text-transform: uppercase; }
#deck .bar h2 .gridv { color: #ef4048; font-size: 11px; text-transform: none; letter-spacing: 0; }
#deck .bar .sp { flex: 1; }
#deck .btn2 { background: #1f0708; border: 1px solid #2b2727; color: #e8e4da; border-radius: 8px; padding: 6px 12px; font-size: 13px; font-weight: 600; cursor: pointer; }
#deck .btn2:hover { border-color: #ef4048; }
#deck .btn2.on { border-color: #ef4048; color: #ef4048; background: rgba(209,35,42,.12); }
#deck .body { flex: 1; display: flex; min-height: 0; }
#deck .left { width: 240px; overflow: auto; background: #0a0303; border-right: 1px solid #2b2727; padding: 10px; }
#deck .main { flex: 1; overflow: hidden; display: flex; flex-direction: column; padding: 14px; }
#deck .right { width: 280px; overflow: auto; background: #0a0303; border-left: 1px solid #2b2727; padding: 10px; }
#deck .preview-hint { color: #96958c; font-size: 12px; margin: 0 0 10px; }
#deck .pages-list button { display: block; width: 100%; text-align: left; background: none; border: 1px solid transparent;
  color: #e8e4da; padding: 7px 10px; border-radius: 8px; cursor: pointer; font-size: 13px; }
#deck .pages-list button.on { background: #1f0708; border-color: #2b2727; }
#deck .pal button { display: block; width: 100%; margin-bottom: 6px; text-align: left; background: #1f0708;
  border: 1px solid #2b2727; color: #e8e4da; padding: 9px 12px; border-radius: 10px; cursor: pointer; font-size: 13px; font-weight: 600; }
#deck .pal button:hover { border-color: #ef4048; }

/* cadre appareil : proportions de l'écran, mis à l'échelle sans scroll ni déformation */
#deck .devbar { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; flex-wrap: wrap; }
#deck .devbar select, #deck .devbar input { background: #060708; color: #e8e4da; border: 1px solid #2b2727; border-radius: 8px; padding: 6px 8px; font-size: 12px; }
#deck .devbar input { width: 64px; }
#deck .devbar .dim { color: #96958c; font-size: 12px; }
#deck .devwrap { }
#deck .device { background: #06080b; border: 2px solid #2b2727; border-radius: 18px; padding: 10px; transform-origin: top left;
  font-family: Electrolize, Bahnschrift, 'Segoe UI', sans-serif; }
#deck .dscreen { overflow: hidden; border-radius: 10px; background: radial-gradient(120% 100% at 50% 0%, #1a0e10 0%, #060708 70%); padding: 8px; }
#deck .dscreen::-webkit-scrollbar { width: 8px; }
#deck .dscreen::-webkit-scrollbar-thumb { background: #2b2727; border-radius: 4px; }

/* la grille : SÉQUENCE auto-tassée (aucune coordonnée) */
#deck .grid { display: grid; grid-template-columns: repeat(3, 1fr); grid-auto-rows: ${ROW_H}px; gap: ${GAP}px; align-content: start; }
#deck .w { background: #130505; border: 1px solid #2b2727; border-radius: 12px; padding: 10px 12px; position: relative;
  min-height: 0; min-width: 0; user-select: none; overflow: hidden; display: flex; flex-direction: column; }
#deck .w .lbl { color: #96958c; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
#deck .w .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
#deck .w .hbar { height: 5px; border-radius: 3px; background: #2b2727; margin-top: 7px; overflow: hidden; }
#deck .w .hbar i { display: block; height: 100%; width: 0; background: #34d399; border-radius: 3px; }
#deck .w svg { flex: 1; min-height: 0; width: 100%; }
#deck canvas { width: 100%; height: 100%; display: block; flex: 1; min-height: 0; }
#deck .w.sel { box-shadow: 0 0 0 1px #ef4048; }
#deck .w.editing { border-style: dashed; border-color: rgba(239,64,72,.45); cursor: move; }
#deck .w.dragging { opacity: .85; box-shadow: 0 10px 30px rgba(0,0,0,.55); z-index: 10; }
#deck .w.inserts::before { content: ''; position: absolute; inset: -8px 0 auto 0; height: 0; border-top: 3px solid #ef4048; z-index: 8; margin-top: -3px; }
#deck .delx { position: absolute; top: 5px; right: 5px; width: 22px; height: 22px; display: none; z-index: 6;
  background: rgba(239,64,72,.18); border: 1px solid rgba(239,64,72,.55); color: #ff7b81; border-radius: 6px;
  font-size: 11px; cursor: pointer; align-items: center; justify-content: center; }
#deck .w.editing .delx { display: flex; }
#deck .w.flash-ok { border-color: #34d399 !important; box-shadow: 0 0 10px rgba(51,209,122,.35); }
#deck .w.flash-err { border-color: #ef4048 !important; box-shadow: 0 0 10px rgba(239,64,72,.35); }
#deck .act-badge { position: absolute; bottom: 5px; right: 8px; top: auto; left: auto; color: #ef4048; font-size: 11px; z-index: 3; opacity: .9; }
/* Interrupteur à bascule Citizen Telemetry : slide chanfreiné + état (rendu identique au mobile) */
#deck .w.toggle { position: relative; }
#deck .toggle .tstate { font: 400 14px/1.2 Electrolize, Bahnschrift, 'Segoe UI', sans-serif; color: #96958c;
  letter-spacing: .03em; margin-top: 3px; text-transform: uppercase; }
#deck .toggle.light-on .tstate { color: #ff7b81; }
#deck .toggle .slide { position: absolute; right: 10px; bottom: 10px; width: 40px; height: 18px;
  border: 1px solid rgba(150,149,140,.55); background: #0a0303; border-radius: 6px 0; }
#deck .toggle .slide span { position: absolute; top: 2px; bottom: 2px; left: 2px; width: 46%;
  background: #96958c; opacity: .55; border-radius: 5px 0; transition: left .15s, right .15s, background .15s, opacity .15s; }
#deck .toggle.light-on .slide { border-color: #ff7b81; background: #200c0e; }
#deck .toggle.light-on .slide span { left: auto; right: 2px; background: #e8e4da; opacity: 1; box-shadow: 0 0 9px #ff7b81; }
/* Anneau boucliers Citizen Telemetry : géométrie exacte de ShieldDiagram (220×190) */
#deck .ring svg { flex: 1; min-height: 0; display: block; overflow: visible; }
#deck .ring circle { fill: none; stroke-width: 9; stroke-linecap: butt; transition: stroke .3s ease; }
#deck .ring .arc-track { stroke: #2b2727; }
#deck .ring .arcv { stroke: #ef4048; }
#deck .ring .arcv.tone-good, #deck .ring .fval.tone-good, #deck .ring .gval.tone-good { stroke: #34d399; fill: #34d399; }
#deck .ring .arcv.tone-caution, #deck .ring .fval.tone-caution, #deck .ring .gval.tone-caution { stroke: #fbbf24; fill: #fbbf24; }
#deck .ring .arcv.tone-danger, #deck .ring .fval.tone-danger, #deck .ring .gval.tone-danger { stroke: #ef4048; fill: #ef4048; }
#deck .ring .fval, #deck .ring .gval { stroke: none; }
#deck .ring text { font-family: Electrolize, Bahnschrift, 'Segoe UI', sans-serif; text-anchor: middle; }
#deck .ring .fnum, #deck .ring .glbl { fill: #96958c; font-size: 8px; font-weight: 600; letter-spacing: .08em; }
#deck .ring .fval { font-size: 12px; font-weight: 700; }
#deck .ring .fval.tone-none { fill: #96958c; }
#deck .ring .gval { font-size: 15px; font-weight: 700; fill: #ff7b81; }
#deck .ring .ship { fill: #320d0f; stroke: #ef4048; stroke-width: 1.5; stroke-linejoin: round; }
#deck .ring .ship.tone-caution { stroke: #fbbf24; fill: #33151a; }
#deck .ring .ship.tone-danger { stroke: #ef4048; fill: #33151a; }
#deck .w.spacer { background: repeating-linear-gradient(135deg, #0f0708 0 10px, #1a0d0e 10px 20px); }
#deck .w.spacer .slbl { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: #4a3a3c; font-size: 11px; text-transform: uppercase; letter-spacing: .1em; }
#deck .ghost { position: fixed; z-index: 99; pointer-events: none; background: #130505; border: 1px solid #ef4048;
  border-radius: 10px; opacity: .92; box-shadow: 0 10px 28px rgba(0,0,0,.55); padding: 6px 12px; color: #e8e4da; font-size: 12px; font-weight: 600; }

#deck .prop { margin-bottom: 10px; }
#deck .prop label { display: block; color: #96958c; font-size: 11px; text-transform: uppercase; margin-bottom: 4px; }
#deck .prop select, #deck .prop input { width: 100%; background: #060708; color: #e8e4da; border: 1px solid #2b2727; border-radius: 8px; padding: 8px; font-size: 13px; }
#deck .acur { background: #1f0708; border: 1px solid #2b2727; border-left: 3px solid #ef4048; border-radius: 8px; padding: 7px 10px; font-size: 12px; color: #96958c; margin-bottom: 6px; }
#deck .acur b { color: #ef4048; font-family: ui-monospace, monospace; }
#deck .apick input { width: 100%; background: #060708; color: #e8e4da; border: 1px solid #2b2727; border-radius: 8px; padding: 8px; font-size: 13px; margin-bottom: 6px; }
#deck .alist { max-height: 300px; overflow: auto; border: 1px solid #2b2727; border-radius: 8px; }
#deck .alist button { display: block; width: 100%; text-align: left; background: none; border: 0; border-bottom: 1px solid #221f1f; color: #e8e4da; padding: 7px 10px; font-size: 12px; cursor: pointer; }
#deck .alist button:hover { background: #1f0708; }
#deck .alist button.on { color: #ef4048; background: #1f0708; }
#deck .acat { padding: 5px 10px 3px; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #96958c; background: #0a0303; position: sticky; top: 0; }
body.deck-noselect { user-select: none; }
`;
  document.head.append(st);
}

/* --------------------------- construction d'un widget (DOM stable) ---------------------------
   Chaque widget est construit UNE fois ; update(snap) ne touche que ses valeurs internes. */
function buildWidget(w: Widget): { el: HTMLElement; update: (snap: TelSnapshot | null) => void } {
  const d = h('div', { class: 'w' });
  const vals = (snap: TelSnapshot | null) => (snap?.values || {}) as Record<string, any>;
  const mk = (cls: string, txt: string) => { const e = h('div', { class: cls }); e.textContent = txt; return e; };
  let update: (snap: TelSnapshot | null) => void = () => undefined;

  switch (w.t) {
    case 'gauge': {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 62');
      const p = (stroke: string) => {
        const e = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        e.setAttribute('d', 'M 14 54 A 40 40 0 1 1 86 54');
        e.setAttribute('fill', 'none'); e.setAttribute('stroke-width', '9'); e.setAttribute('stroke-linecap', 'round');
        e.setAttribute('pathLength', '100'); e.setAttribute('stroke', stroke); return e;
      };
      svg.append(p('#2b2727'));
      const arc = p('#34d399'); arc.setAttribute('stroke-dasharray', '0 100'); svg.append(arc);
      const gv = mk('val', '—'); gv.style.fontSize = '16px';
      d.append(mk('lbl', w.label || fieldLabel(w.field)), svg, gv);
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
        arc.setAttribute('stroke-dasharray', (frac == null ? 0 : Math.round(frac * 100)) + ' 100');
        arc.setAttribute('stroke', frac == null ? '#96958c' : frac < .15 ? '#ef4048' : frac < .35 ? '#fbbf24' : '#34d399');
        gv.textContent = f ? (f.text || '—') : '—';
      };
      break;
    }
    case 'bar': {
      const b = h('div', { class: 'hbar' }); b.append(h('i'));
      d.append(mk('lbl', w.label || fieldLabel(w.field)), mk('val', '—'), b);
      const val = d.querySelector('.val') as HTMLElement, fill = d.querySelector('.hbar i') as HTMLElement;
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
        fill.style.width = (frac == null ? 0 : Math.round(frac * 100)) + '%';
        val.textContent = f ? (f.text || '—') : '—';
      };
      break;
    }
    case 'value': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)), mk('val', '—'));
      const val = d.querySelector('.val') as HTMLElement;
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        val.textContent = f ? (f.text ?? String(f.num ?? '—')) : '—';
      };
      break;
    }
    case 'pip': {
      const box = h('div', { style: 'display:flex;gap:3px;margin-top:8px;flex:1;align-items:stretch' });
      d.append(mk('lbl', w.label || fieldLabel(w.field)), box);
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        const n = f?.num != null ? Math.round(f.num) : null, max = f?.max != null ? Math.round(f.max) : null;
        clear(box);
        if (max) for (let i = 0; i < max; i++) box.append(h('i', { style: `flex:1;border-radius:2px;background:${i < (n || 0) ? '#ef4048' : '#2b2727'}` }));
        else box.textContent = '—';
      };
      break;
    }
    case 'lamp': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)), h('div', { style: 'flex:1;display:flex;align-items:center' },
        h('span', { class: 'lampdot', style: 'display:inline-block;width:18px;height:18px;border-radius:50%;background:#2b2727' })), mk('val', '—'));
      const dot = d.querySelector('.lampdot') as HTMLElement, val = d.querySelector('.val') as HTMLElement;
      val.style.fontSize = '13px';
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        const on = stateOn(f);
        dot.style.background = on ? '#ef4048' : '#2b2727';
        dot.style.boxShadow = on ? '0 0 8px #ef4048' : 'none';
        val.textContent = f ? (f.text || (on ? 'alerte' : 'nominal')) : '—';
        val.style.color = on ? '#ef4048' : '#96958c';
      };
      break;
    }
    case 'graph': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)));
      const cv = document.createElement('canvas'); d.append(cv);
      update = () => drawGraph(cv, (w.field && graphSamples.get(w.field)) || []);
      break;
    }
    case 'ring': {
      // Diagramme boucliers — port exact de ShieldDiagram.svelte (Citizen Telemetry), identique au mobile :
      // 4 arcs centrés (1 en haut), qui se vident vers leur milieu, n° de face + %, GLOBAL sous le vaisseau.
      const CX = 110, CY = 95, R = 58, LR = 82, SEG = 90, GAP = 8, SPAN = SEG - GAP;
      const KEYS = ['shield_front', 'shield_right', 'shield_back', 'shield_left'];
      d.classList.add('ring');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 220 190');
      const mkEl = (tag: string, cls?: string) => {
        const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
        if (cls) e.setAttribute('class', cls); return e;
      };
      const arcs: SVGElement[] = [], fvals: SVGElement[] = [];
      for (let i = 0; i < 4; i++) {
        const mid = i * SEG;
        const track = mkEl('circle', 'arc-track');
        track.setAttribute('cx', String(CX)); track.setAttribute('cy', String(CY)); track.setAttribute('r', String(R));
        track.setAttribute('pathLength', '360'); track.setAttribute('stroke-dasharray', SPAN + ' 360');
        track.setAttribute('transform', 'rotate(' + (mid - SPAN / 2 - 90) + ' ' + CX + ' ' + CY + ')');
        svg.append(track);
        const arc = mkEl('circle', 'arcv');
        arc.setAttribute('cx', String(CX)); arc.setAttribute('cy', String(CY)); arc.setAttribute('r', String(R));
        arc.setAttribute('pathLength', '360'); arc.setAttribute('stroke-dasharray', '0 360');
        svg.append(arc); arcs.push(arc);
        const rad = ((mid - 90) * Math.PI) / 180;
        const px = CX + LR * Math.cos(rad), py = CY + LR * Math.sin(rad);
        const num = mkEl('text', 'fnum');
        num.setAttribute('x', px.toFixed(1)); num.setAttribute('y', (py - 5).toFixed(1)); num.textContent = String(i + 1);
        const val = mkEl('text', 'fval tone-none');
        val.setAttribute('x', px.toFixed(1)); val.setAttribute('y', (py + 8).toFixed(1)); val.textContent = '—';
        svg.append(num, val); fvals.push(val);
      }
      const shipPath = mkEl('path', 'ship');
      shipPath.setAttribute('d', 'M110 58 117 74 128 80 124 96 110 91 96 96 92 80 103 74Z');
      const gval = mkEl('text', 'gval tone-none'); gval.setAttribute('x', '110'); gval.setAttribute('y', '125'); gval.textContent = '—';
      const glbl = mkEl('text', 'glbl'); glbl.setAttribute('x', '110'); glbl.setAttribute('y', '136'); glbl.textContent = 'GLOBAL';
      svg.append(shipPath, gval, glbl);
      d.append(mk('lbl', w.label || 'Boucliers'), svg);
      update = (snap) => {
        const v = vals(snap);
        let sum = 0, n = 0;
        const pcOf = (f: any) => (f?.frac != null ? Math.round(Math.max(0, Math.min(1, f.frac)) * 100) : null);
        for (let i = 0; i < 4; i++) {
          const pc = pcOf(v[KEYS[i]]);
          const mid = i * SEG;
          const span = pc == null ? 0 : SPAN * pc / 100;
          const tone = pc == null ? 'none' : pc >= 60 ? 'good' : pc >= 30 ? 'caution' : 'danger';
          arcs[i].setAttribute('stroke-dasharray', span + ' 360');
          arcs[i].setAttribute('transform', 'rotate(' + (mid - span / 2 - 90) + ' ' + CX + ' ' + CY + ')');
          arcs[i].setAttribute('class', 'arcv tone-' + tone);
          fvals[i].textContent = pc == null ? '—' : pc + '%';
          fvals[i].setAttribute('class', 'fval tone-' + tone);
          if (pc != null) { sum += pc; n++; }
        }
        gval.textContent = n ? Math.round(sum / n) + '%' : '—';
        gval.setAttribute('class', 'gval ' + (n ? (sum / n >= 60 ? 'tone-good' : sum / n >= 30 ? 'tone-caution' : 'tone-danger') : 'tone-none'));
        const hull = v.hull?.frac != null ? v.hull.frac * 100 : null;
        shipPath.setAttribute('class', 'ship' + (hull == null ? '' : hull >= 60 ? '' : hull >= 30 ? ' tone-caution' : ' tone-danger'));
      };
      break;
    }
    case 'ship': {
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 120 70');
      svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      const rect = (x: number, y: number, w2: number, h2: number) => {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', String(x)); r.setAttribute('y', String(y)); r.setAttribute('width', String(w2)); r.setAttribute('height', String(h2));
        r.setAttribute('rx', '4'); r.setAttribute('fill', '#2b2727'); svg.append(r); return r;
      };
      const hull = rect(30, 10, 60, 50); hull.setAttribute('stroke', '#1f0708');
      const fl = rect(20, 10, 9, 50), fr = rect(91, 10, 9, 50), ff = rect(30, 2, 60, 7), fb = rect(30, 61, 60, 7);
      d.append(mk('lbl', w.label || 'Boucliers'), svg);
      update = (snap) => {
        const v = vals(snap);
        for (const [el, f] of [[fl, v.shield_left], [fr, v.shield_right], [ff, v.shield_front], [fb, v.shield_back]] as [SVGElement, any][]) {
          const frac = f?.frac;
          el.setAttribute('fill', frac == null ? '#2b2727' : frac < .15 ? '#ef4048' : frac < .35 ? '#fbbf24' : '#34d399');
        }
      };
      break;
    }
    case 'toggle': {
      // Interrupteur Citizen Telemetry : slide chanfreiné en bas à droite + état (identique au mobile)
      d.classList.add('toggle');
      const chip = h('span', { class: 'tstate' }, 'OFF');
      d.append(mk('lbl', w.label || 'Toggle'), chip, h('span', { class: 'slide' }, h('span')));
      let st = false;
      (d as any)._getToggle = () => st;
      (d as any)._setToggle = (v: boolean) => { st = !!v; chip.textContent = st ? 'ON' : 'OFF'; d.classList.toggle('light-on', st); };
      (d as any)._setToggle(false);
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        if (f) (d as any)._setToggle(stateOn(f));
        else (d as any)._setToggle(st);
      };
      break;
    }
    case 'route': {
      // Aperçu TRAJET : les données vivent sur le PC (route + courses poussées au hub) —
      // ici, zone réservée avec explication ; le mobile reçoit les vraies valeurs via /appdata.
      d.classList.add('route');
      d.append(mk('lbl', w.label || 'Trajet'),
        h('div', { class: 'rph', style: 'flex:1;display:flex;align-items:center;justify-content:center;text-align:center;color:#96958c;font-size:12px;padding:8px' },
          'Route en cours + courses du jour — données poussées par l’onglet Trajet du PC (rafraîchi toutes les 8 s sur le mobile).'));
      break;
    }
    case 'spacer': {
      // Tuile vide : ne sert qu'à caler les autres dans la séquence.
      d.classList.add('spacer');
      break;
    }
    case 'button': {
      d.style.padding = '0'; d.style.border = '0'; d.style.background = 'none';
      d.append(h('button', { class: 'btn2', style: 'width:100%;height:100%;min-height:52px;' }, w.label || w.action || '?'));
      break;
    }
  }
  return { el: d, update };
}

/** État ON/OFF d'un champ : bool natif, texte ON/true/OUI, ou nombre > 0. */
function stateOn(f: any): boolean {
  if (!f) return false;
  if (f.on === true) return true;
  if (f.on === false) return false;
  const t = String(f.text || '').trim().toUpperCase();
  if (t === 'ON' || t === 'TRUE' || t === 'OUI') return true;
  if (t === 'OFF' || t === 'FALSE' || t === 'NON') return false;
  if (typeof f.num === 'number') return f.num > 0;
  return false;
}

const FIELDS_CACHE: TelFieldMeta[] = [];
const ACTIONS_CACHE: { name: string; category: string }[] = [];
const graphSamples = new Map<string, number[]>();
function sampleGraphs(snap: TelSnapshot | null) {
  const v = (snap?.values || {}) as Record<string, any>;
  for (const w of layout.pages[curPage]?.widgets || []) {
    if (w.t !== 'graph' || !w.field) continue;
    const f = v[w.field];
    if (f?.num != null) {
      const arr = graphSamples.get(w.field) || [];
      arr.push(f.num); if (arr.length > 90) arr.shift();
      graphSamples.set(w.field, arr);
    }
  }
}
function drawGraph(cv: HTMLCanvasElement, samples: number[]) {
  const ctx = cv.getContext('2d'); if (!ctx) return;
  const W = cv.clientWidth || 300, H = cv.clientHeight || 60;
  cv.width = W * devicePixelRatio; cv.height = H * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (samples.length < 2) return;
  const min = Math.min(...samples), max = Math.max(...samples), rng = (max - min) || 1;
  ctx.strokeStyle = '#2b2727'; ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
  ctx.strokeStyle = '#ef4048'; ctx.lineWidth = 2; ctx.beginPath();
  samples.forEach((s, i) => {
    const x = i / (samples.length - 1) * (W - 4) + 2;
    const y = H - 6 - (s - min) / rng * (H - 12);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke(); ctx.lineWidth = 1;
}

function fieldLabel(id?: string): string {
  if (!id) return '—';
  const meta = FIELDS_CACHE.find((f) => f.id === id); return meta ? (meta.long_label || meta.label) : (id || '—');
}

/* sélecteurs recherchables : action ou champ, avec bandeau de la sélection courante */
function buildActionPicker(onPick: (name: string) => void, current?: string, withNone = false): HTMLElement {
  const wrap = h('div', { class: 'apick' });
  let cur = current;
  const banner = h('div', { class: 'acur' });
  const paintBanner = () => {
    clear(banner);
    if (cur) banner.append('⚡ Action courante : ', h('b', {}, cur));
    else banner.append(withNone ? 'Aucune action' : 'Action non définie');
  };
  paintBanner();
  const input = h('input', { type: 'search', placeholder: '🔍 Rechercher une action…' }) as HTMLInputElement;
  const list = h('div', { class: 'alist' });
  const markSel = (name: string) => {
    for (const b of [...list.querySelectorAll('button')] as HTMLElement[]) b.classList.toggle('on', b.dataset.aname === name);
  };
  const renderList = () => {
    clear(list);
    const q = input.value.trim().toLowerCase();
    const cats = new Map<string, { name: string; category: string }[]>();
    for (const a of ACTIONS_CACHE) {
      if (q && !a.name.toLowerCase().includes(q) && !a.category.toLowerCase().includes(q)) continue;
      if (!cats.has(a.category)) cats.set(a.category, []);
      cats.get(a.category)!.push(a);
    }
    for (const [cat, items] of [...cats.entries()].sort()) {
      list.append(h('div', { class: 'acat' }, cat));
      for (const a of items) {
        const b = h('button', { type: 'button', class: cur === a.name ? 'on' : '', 'data-aname': a.name }, a.name);
        b.addEventListener('click', () => { cur = a.name; onPick(a.name); markSel(a.name); paintBanner(); });
        list.append(b);
      }
    }
    if (!list.children.length) list.append(h('p', { class: 'preview-hint', style: 'padding:8px' }, 'Aucune action trouvée.'));
  };
  input.addEventListener('input', renderList);
  renderList();
  wrap.append(banner, input, list);
  return wrap;
}

function buildFieldPicker(onPick: (id: string) => void, current?: string, withNone = false): HTMLElement {
  const wrap = h('div', { class: 'apick' });
  let cur = current;
  const banner = h('div', { class: 'acur' });
  const paintBanner = () => {
    clear(banner);
    if (cur) banner.append('Champ relié : ', h('b', {}, fieldLabel(cur)), ' ', h('span', { style: 'opacity:.7' }, '(' + cur + ')'));
    else banner.append('Aucun champ');
  };
  paintBanner();
  const input = h('input', { type: 'search', placeholder: '🔍 Rechercher un champ…' }) as HTMLInputElement;
  const list = h('div', { class: 'alist' });
  const renderList = () => {
    clear(list);
    const q = input.value.trim().toLowerCase();
    const cats = new Map<string, TelFieldMeta[]>();
    for (const f of FIELDS_CACHE) {
      if (q && !f.id.toLowerCase().includes(q) && !(f.long_label || f.label || '').toLowerCase().includes(q) && !f.kind.toLowerCase().includes(q)) continue;
      if (!cats.has(f.kind)) cats.set(f.kind, []);
      cats.get(f.kind)!.push(f);
    }
    for (const [kind, items] of [...cats.entries()].sort()) {
      list.append(h('div', { class: 'acat' }, kind));
      for (const f of items) {
        const b = h('button', { type: 'button', class: cur === f.id ? 'on' : '', 'data-fid': f.id },
          (f.long_label || f.label) + (f.unit ? ' (' + f.unit + ')' : ''));
        b.addEventListener('click', () => { cur = f.id; onPick(f.id); renderList(); paintBanner(); });
        list.append(b);
      }
    }
    if (!list.children.length) list.append(h('p', { class: 'preview-hint', style: 'padding:8px' }, 'Aucun champ trouvé.'));
  };
  input.addEventListener('input', renderList);
  renderList();
  wrap.append(banner, input, list);
  return wrap;
}

/* ------------------------------- état + UI ------------------------------- */
let layout: DeckLayout = norm(loadHubLayout());
let curPage = 0;
let selected: number | null = null;
let editMode = false;
let dragJustNow = false;
let cleanupFns: (() => void)[] = [];

export function openDeckEditor(): void {
  injectStyles();
  const root = document.createElement('div');
  root.id = 'deck';
  document.body.append(root);
  document.body.style.overflow = 'hidden';

  let built: { el: HTMLElement; update: (snap: TelSnapshot | null) => void }[] = [];

  const close = () => {
    root.remove(); document.body.style.overflow = '';
    cleanupFns.forEach((f) => f()); cleanupFns = [];
    saveHubLayout(layout);
  };

  const onTel = (e: Event) => {
    if (!root.isConnected) return;
    const snap = (e as CustomEvent<TelSnapshot>).detail;
    sampleGraphs(snap);
    for (const b of built) b.update(snap);
  };
  window.addEventListener('aterre-telemetry', onTel);
  cleanupFns.push(() => window.removeEventListener('aterre-telemetry', onTel));
  void Tel.catalog().then((f) => {
    // Re-peuplé à chaque ouverture de l'éditeur : on vide d'abord, sinon les listes
    // de champs/actions se dupliquent à chaque fois (champs et actions « en triple »).
    FIELDS_CACHE.length = 0; FIELDS_CACHE.push(...f);
    paintPreview(); paintProps();
  });
  void Tel.actions().then((a) => {
    ACTIONS_CACHE.length = 0; ACTIONS_CACHE.push(...a);
    paintProps();
  });

  /* barre */
  const savedMsg = h('span', { style: 'color:#34d399;font-size:12px;display:none' }, '✓ poussé au hub');
  const editBtn = h('button', { class: 'btn2', type: 'button', title: 'Mode édition : déplacer (glisser), largeur/hauteur (réglages à droite), supprimer' }, '✏️ Édition');
  editBtn.addEventListener('click', () => {
    editMode = !editMode;
    editBtn.classList.toggle('on', editMode);
    editBtn.textContent = editMode ? '✓ Quitter l’édition' : '✏️ Édition';
    paintPreview();
    if (editMode) paintProps();
  });
  const bar = h('div', { class: 'bar' },
    h('h2', {}, '✈ Éditeur du tableau de bord mobile ', h('span', { class: 'gridv' }, '· v4 séquence')),
    editBtn, savedMsg,
    h('span', { class: 'sp' }),
    h('button', { class: 'btn2', type: 'button', onclick: () => { layout = norm(loadHubLayout()); paintAll(); } }, '↺ Recharger'),
    h('button', { class: 'btn2', type: 'button', onclick: () => {
      saveHubLayout(layout);
      savedMsg.style.display = 'inline';
      window.setTimeout(() => { savedMsg.style.display = 'none'; }, 1500);
    } }, '💾 Enregistrer & pousser'),
    h('button', { class: 'btn2', type: 'button', onclick: () => { saveHubLayout(layout); close(); } }, '✕ Fermer'),
  );

  /* colonne gauche : pages + palette */
  const pagesList = h('div', { class: 'pages-list' });
  const left = h('div', { class: 'left' },
    h('p', { class: 'preview-hint' }, 'Pages'),
    pagesList,
    h('div', { style: 'margin-top:8px;display:flex;gap:6px;flex-wrap:wrap' },
      h('button', { class: 'btn2', type: 'button', onclick: () => {
        const name = window.prompt('Nom de la page :', 'Page ' + (layout.pages.length + 1)); if (!name) return;
        layout.pages.push({ name, widgets: [] }); curPage = layout.pages.length - 1; selected = null; paintAll();
      } }, '+ Page'),
      h('button', { class: 'btn2', type: 'button', onclick: () => {
        const name = window.prompt('Nouveau nom :', layout.pages[curPage]?.name || ''); if (!name) return;
        layout.pages[curPage].name = name; paintPages();
      } }, '✎'),
      h('button', { class: 'btn2', type: 'button', onclick: () => {
        if (layout.pages.length <= 1) { window.alert('Il faut au moins une page.'); return; }
        if (!window.confirm('Supprimer « ' + layout.pages[curPage].name + ' » ?')) return;
        layout.pages.splice(curPage, 1); curPage = 0; selected = null; paintAll();
      } }, '🗑'),
    ),
    h('p', { class: 'preview-hint', style: 'margin-top:16px' }, 'Widgets — clic pour ajouter (en fin de page)'),
    (() => {
      const pal = h('div', { class: 'pal' });
      for (const p of WIDGET_TYPES) {
        pal.append(h('button', { type: 'button', onclick: () => {
          const w: Widget = p.t === 'button' ? { t: 'button', action: 'v_lights', label: 'Lumières' }
            : p.t === 'toggle' ? { t: 'toggle', action: 'v_power_toggle_shields', label: 'Boucliers' }
            : p.t === 'route' ? { t: 'route', size: 3, h: 3 }
            : p.t === 'spacer' ? { t: 'spacer' }
            : { t: p.t, field: defaultFieldFor(p.t) };
          if (p.t === 'ship' || p.t === 'graph') { w.size = 2; w.h = 2; }
          layout.pages[curPage].widgets.push(w);
          selected = layout.pages[curPage].widgets.length - 1;
          paintAll();
        } }, p.label));
      }
      return pal;
    })(),
  );
  function defaultFieldFor(t: string): string {
    if (t === 'pip') return 'pwr_weapons';
    if (t === 'lamp') return 'ann_shld';
    if (t === 'graph') return 'speed';
    if (t === 'toggle' || t === 'ship') return 'hull';
    return 'hull';
  }

  /* cadre appareil (proportions, à l'échelle) */
  const grid = h('div', { class: 'grid' });
  const screen = h('div', { class: 'dscreen' }, grid);
  const device = h('div', { class: 'device' }, screen);
  const deviceWrap = h('div', { style: 'flex:0 0 auto;overflow:hidden' }, device);
  let deviceScale = 1;
  function fitDevice() {
    const dw = layout.device?.w || 390, dh = layout.device?.h || 844;
    const availW = Math.max(240, main.clientWidth - 46);
    const availH = Math.max(240, main.clientHeight - 118);
    deviceScale = Math.min(availW / (dw + 24), availH / (dh + 24), 1.6);
    device.style.transform = 'scale(' + deviceScale + ')';
    deviceWrap.style.width = (dw + 24) * deviceScale + 'px';
    deviceWrap.style.height = (dh + 24) * deviceScale + 'px';
    deviceWrap.style.marginLeft = Math.max(0, (availW - (dw + 24) * deviceScale) / 2) + 'px';
  }
  const devSel = h('select') as HTMLSelectElement;
  const devW = h('input', { type: 'number', min: '240', max: '1600', title: 'Largeur logique en px' }) as HTMLInputElement;
  const devH = h('input', { type: 'number', min: '320', max: '2160', title: 'Hauteur logique en px' }) as HTMLInputElement;
  const applyDevice = (w: number, hh: number) => {
    layout.device = { w, h: hh };
    DEVICE_W = w;
    screen.style.width = w + 'px'; screen.style.height = hh + 'px';
    devW.value = String(w); devH.value = String(hh);
    fitDevice(); paintPreview();
  };
  devSel.append(h('option', { value: '' }, '📱 Appareil…'));
  for (const p of DEVICE_PRESETS) {
    const o = h('option', { value: p.w + 'x' + p.h }, p.name);
    if (layout.device?.w === p.w && layout.device?.h === p.h) (o as HTMLOptionElement).selected = true;
    devSel.append(o);
  }
  devSel.addEventListener('change', () => {
    const [w, hh] = (devSel.value || '').split('x').map(Number);
    if (w && hh) applyDevice(w, hh);
  });
  for (const inp of [devW, devH]) inp.addEventListener('change', () => {
    const w = Math.max(240, Math.min(1600, Number(devW.value) || 390));
    const hh = Math.max(320, Math.min(2160, Number(devH.value) || 844));
    applyDevice(w, hh);
    devSel.value = '';
  });
  const ro = new ResizeObserver(() => fitDevice());
  ro.observe(document.body);
  cleanupFns.push(() => ro.disconnect());

  const devbar = h('div', { class: 'devbar' },
    h('span', { class: 'dim' }, '📱 Proportions de ton écran :'),
    devSel, devW, h('span', { class: 'dim' }, '×'), devH, h('span', { class: 'dim' }, 'px (logique)'));

  const main = h('div', { class: 'main' },
    h('p', { class: 'preview-hint' }, 'Les tuiles remplissent la grille dans l’ordre — jamais de trou, jamais de chevauchement. ✏️ Édition : glisse une tuile DEVANT une autre pour la placer, ✕ pour supprimer. Hors édition, un clic ouvre les réglages.'),
    devbar, deviceWrap);

  /* propriétés */
  const props = h('div', { class: 'right' });
  root.append(bar, h('div', { class: 'body' }, left, main, props));

  function paintAll() { paintPages(); paintPreview(); paintProps(); saveHubLayout(layout); }
  function paintPages() {
    clear(pagesList);
    layout.pages.forEach((p, i) => {
      pagesList.append(h('button', { class: i === curPage ? 'on' : '', type: 'button', onclick: () => { curPage = i; selected = null; paintAll(); } }, p.name + ' (' + p.widgets.length + ')'));
    });
  }

  /* réordonnancement : glisser une tuile devant une autre (liseré d'insertion, calme) */
  function startDrag(e: PointerEvent, d: HTMLElement, fromIdx: number) {
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY;
    let moved = false;
    let insertAt = fromIdx;
    const ghost = h('div', { class: 'ghost' }, '⠿ ' + (d.querySelector('.lbl')?.textContent || 'tuile'));
    root.append(ghost);
    const moveGhost = (x: number, y: number) => { ghost.style.left = (x + 12) + 'px'; ghost.style.top = (y - 12) + 'px'; };
    moveGhost(e.clientX, e.clientY);
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 8) return;
      moved = true;
      document.body.classList.add('deck-noselect');
      d.classList.add('dragging');
      moveGhost(ev.clientX, ev.clientY);
      // cible = tuile sous le curseur → insertion DEVANT elle
      const tiles = [...grid.children] as HTMLElement[];
      let target: HTMLElement | null = null;
      for (const sib of tiles) {
        if (sib === d) continue;
        const r = sib.getBoundingClientRect();
        if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top - 6 && ev.clientY <= r.bottom + 6) target = sib;
      }
      for (const sib of tiles) sib.classList.toggle('inserts', !!(sib === target && sib !== d));
      insertAt = target ? Number(target.dataset.idx) : fromIdx;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      ghost.remove();
      document.body.classList.remove('deck-noselect');
      d.classList.remove('dragging');
      for (const sib of grid.children) sib.classList.remove('inserts');
      if (moved && insertAt !== fromIdx) {
        const ws = layout.pages[curPage].widgets;
        const [moved2] = ws.splice(fromIdx, 1);
        ws.splice(insertAt, 0, moved2);
        selected = insertAt;
        dragJustNow = true;
        window.setTimeout(() => { dragJustNow = false; }, 350);
        paintAll();
      } else if (!moved) {
        selected = fromIdx; paintPreview(); paintProps();
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function paintPreview() {
    clear(grid);
    built = [];
    const snap = lastTelemetry();
    const page = layout.pages[curPage];
    if (!page) return;
    page.widgets.forEach((w, i) => {
      const bw = buildWidget(w);
      const d = bw.el;
      d.style.gridColumn = 'span ' + wSize(w);
      d.style.gridRow = 'span ' + wRows(w);
      if (i === selected) d.classList.add('sel');
      if (editMode) d.classList.add('editing');
      d.dataset.idx = String(i);
      // badge ⚡ indicatif (l'action configurée)
      if ((w.action || w.action2) && w.t !== 'button') {
        d.classList.add('act');
        const title = w.t === 'toggle' ? 'Toggle : ' + (w.action || '?') : 'Action au clic : ' + (w.action || '?');
        d.append(h('span', { class: 'act-badge', title }, '⚡'));
      }
      // test du déclenchement : sur mobile uniquement ; ici clic = réglages
      if (editMode && w.t === 'spacer') {
        d.append(h('span', { class: 'slbl' }, 'vide'));
      }
      if (editMode) {
        const delx = h('button', { class: 'delx', type: 'button', title: 'Supprimer cette tuile' }, '✕');
        delx.addEventListener('click', (e) => {
          e.stopPropagation();
          page.widgets.splice(i, 1); selected = null; paintAll();
        });
        d.append(delx);
      }
      // déplacement : TOUTE la tuile en mode édition
      d.addEventListener('pointerdown', (e) => {
        if (!editMode || e.button !== 0) return;
        if ((e.target as HTMLElement).closest('.delx')) return;
        startDrag(e, d, i);
      });
      // clic = sélection + réglages (les deux modes) ; hors édition, la tuile déclenche
      // aussi son action de cockpit via le SDK (comme sur le téléphone).
      d.addEventListener('click', (e) => {
        if (dragJustNow) return;
        if ((e.target as HTMLElement).closest('.delx')) return;
        const fire = !editMode && !!(w.action || (w as Widget & { action2?: string }).action2) && w.t !== 'spacer';
        selected = i; paintPreview(); paintProps();
        if (fire) {
          const nd = grid.children[i] as HTMLElement | undefined;
          if (nd) void fireWidgetAction(w, nd);
        }
      });
      grid.append(d);
      built.push(bw);
    });
    for (const b of built) b.update(snap);
    if (!page.widgets.length) grid.append(h('p', { class: 'preview-hint' }, 'Page vide : ajoute des widgets depuis la palette à gauche.'));
  }

  function paintProps() {
    clear(props);
    const w = selected != null ? layout.pages[curPage].widgets[selected] : null;
    if (!w) { props.append(h('p', { class: 'preview-hint' }, 'Sélectionne une tuile pour éditer ses réglages.')); return; }
    props.append(h('p', { class: 'preview-hint' }, 'Tuile « ' + (w.label || w.t) + ' »',
      editMode ? null : h('span', { style: 'opacity:.7' }, ' — passe en ✏️ Édition pour la déplacer/supprimer')));

    if (w.t === 'spacer') {
      props.append(h('p', { class: 'preview-hint' }, 'Tuile vide : elle ne fait que caler les tuiles suivantes (réglez sa largeur et sa hauteur ci-dessous).'));
    } else if (w.t === 'button') {
      props.append(h('div', { class: 'prop' }, h('label', {}, 'Action du jeu (recherche)'),
        buildActionPicker((name) => { w.action = name; paintPreview(); saveHubLayout(layout); }, w.action)));
      props.append(h('div', { class: 'prop' }, h('label', {}, '⚡ 2ᵉ appui (optionnel — ex : éteindre)'),
        buildActionPicker((name) => { w.action2 = name || undefined; paintPreview(); saveHubLayout(layout); }, w.action2, true)));
    } else if (w.t === 'toggle') {
      props.append(h('div', { class: 'prop' }, h('label', {}, '⚡ Action (à chaque appui — le jeu bascule l’état)'),
        buildActionPicker((name) => { w.action = name; paintPreview(); saveHubLayout(layout); }, w.action)));
      props.append(h('div', { class: 'prop' }, h('label', {}, 'Source de l’état ON/OFF (optionnel, pour l’affichage)'),
        buildFieldPicker((id) => { w.field = id; paintPreview(); saveHubLayout(layout); }, w.field)));
    } else if (w.t !== 'ship' && w.t !== 'ring' && w.t !== 'route' && w.t !== 'spacer') {
      props.append(h('div', { class: 'prop' }, h('label', {}, 'Champ de télémétrie (recherche)'),
        buildFieldPicker((id) => { w.field = id; paintPreview(); saveHubLayout(layout); }, w.field)));
      if (w.t !== 'gauge') { /* jauge : action au clic optionnelle aussi */
        props.append(h('div', { class: 'prop' }, h('label', {}, '⚡ Action au clic (optionnel)'),
          buildActionPicker((name) => { w.action = name; paintPreview(); saveHubLayout(layout); }, w.action, true)));
      }
    }

    const lab = h('input', { type: 'text', placeholder: 'Libellé personnalisé (optionnel)', value: w.label || '', style: w.t === 'spacer' ? 'display:none' : '' });
    lab.addEventListener('change', () => { w.label = lab.value || undefined; paintPreview(); saveHubLayout(layout); });
    if (w.t !== 'spacer') props.append(h('div', { class: 'prop' }, h('label', {}, 'Libellé'), lab));

    const sizeSel = h('select');
    for (const s of [1, 2, 3]) sizeSel.append(h('option', { value: String(s), selected: wSize(w) === s },
      s === 1 ? 'Petite — 1 colonne' : s === 2 ? 'Large — 2 colonnes' : 'Pleine largeur — 3 colonnes'));
    sizeSel.addEventListener('change', () => { w.size = Number(sizeSel.value); paintPreview(); saveHubLayout(layout); });
    props.append(h('div', { class: 'prop' }, h('label', {}, 'Largeur'), sizeSel));

    const hSel = h('select');
    for (const r of [1, 2, 3]) hSel.append(h('option', { value: String(r), selected: wRows(w) === r },
      r === 1 ? 'Basse — 1 ligne' : r === 2 ? 'Normale — 2 lignes' : 'Haute — 3 lignes'));
    hSel.addEventListener('change', () => { w.h = Number(hSel.value); paintPreview(); saveHubLayout(layout); });
    props.append(h('div', { class: 'prop' }, h('label', {}, 'Hauteur'), hSel));

    // réordonnancement sans drag (fiable) : reculer / avancer
    if (selected != null) {
      const ws = layout.pages[curPage].widgets;
      props.append(h('div', { class: 'prop' }, h('label', {}, 'Position dans la séquence'),
        h('div', { style: 'display:flex;gap:6px' },
          h('button', { class: 'btn2', type: 'button', style: 'flex:1', disabled: selected === 0 ? true : null, onclick: () => {
            if (selected! > 0) { const [m] = ws.splice(selected!, 1); ws.splice(selected! - 1, 0, m); selected = selected! - 1; paintAll(); }
          } }, '◀ Reculer'),
          h('button', { class: 'btn2', type: 'button', style: 'flex:1', disabled: selected >= ws.length - 1 ? true : null, onclick: () => {
            if (selected! < ws.length - 1) { const [m] = ws.splice(selected!, 1); ws.splice(selected! + 1, 0, m); selected = selected! + 1; paintAll(); }
          } }, 'Avancer ▶'),
        )));
      props.append(h('button', { class: 'btn2', type: 'button', style: 'width:100%;color:#ff7b81;border-color:rgba(239,64,72,.5)', onclick: () => {
        ws.splice(selected!, 1); selected = null; paintAll();
      } }, '🗑 Supprimer cette tuile'));
    }
  }

  applyDevice(layout.device?.w || 390, layout.device?.h || 844);
  paintAll();
}
