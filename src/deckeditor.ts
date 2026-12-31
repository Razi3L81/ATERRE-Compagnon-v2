/* Éditeur du tableau de bord mobile (clé en main) — plein écran dans le compagnon.
   Construis tes pages de cockpit clic & drop : widgets graphiques (jauges arc, barres, valeurs,
   pips, lampes, graphes temps réel, hologramme vaisseau, boutons d'actions SDK).
   Le layout est stocké dans le localStorage du PC et poussé au hub : tous les écrans
   appairés (téléphone, tablette…) affichent les mêmes pages en direct.

   Architecture (v2, repensée) :
   - DOM STABLE : chaque widget est construit une seule fois et expose update(snap) qui ne
     touche que ses valeurs internes. La télémétrie ne reconstruit JAMAIS la grille —
     c'est ce qui rendait le drag impossible.
   - Déplacement par poignée ⠿ dédiée (hovertool), fantôme qui suit le curseur et
     emplacement en pointillés montrant la destination. L'ordre est appliqué au
     relâchement, la grille n'est redessinée qu'une fois. Zéro chevauchement possible
     (la grille réorganise, elle ne superpose pas).

   Partagé avec le mobile (mobile_page.rs) : même schéma de layout —
   { pages: [{ name, widgets: [{ t, field?, action?, label?, size? }] }] } */

import { lastTelemetry, Tel, type TelFieldMeta, type TelSnapshot } from './telemetry';
import { clear, h } from './util';
import { loadHubLayout, saveHubLayout } from './hub';

interface Widget { t: string; field?: string; action?: string; action2?: string; label?: string; size?: number; x?: number; y?: number; h?: number }
interface DeckPage { name: string; widgets: Widget[] }
interface DeckLayout { pages: DeckPage[]; device?: { w: number; h: number } }

/* Métriques partagées PC/mobile : 3 colonnes, ligne logique de 96px, écart 8px.
   PC et mobile rendent EXACTEMENT la même grille aux mêmes coordonnées. */
const GAP = 8, ROW_H = 96, NCOLS = 3;
// Largeur d'une colonne dérivée de l'appareil choisi ((1024-16-16)/3), PAS mesurée
// sur le DOM : déterministe, identique au mobile, insensible au timing du rendu.
const SCREEN_PAD = 16;
let DEVICE_W = 390;
const cellWc = () => (DEVICE_W - SCREEN_PAD - (NCOLS - 1) * GAP) / NCOLS;

const WIDGET_TYPES: { t: string; label: string }[] = [
  { t: 'gauge', label: '🎯 Jauge' }, { t: 'bar', label: '▬ Barre' }, { t: 'value', label: '123 Valeur' },
  { t: 'pip', label: '⠿ Pips' }, { t: 'lamp', label: '💡 Lampe' }, { t: 'graph', label: '📈 Graphe' },
  { t: 'ship', label: '🚀 Vaisseau (boucliers)' }, { t: 'toggle', label: '⏻ Toggle (ON/OFF)' }, { t: 'button', label: '🔘 Bouton' },
];

const DEFAULT_LAYOUT: DeckLayout = { pages: [
  { name: 'Vol', widgets: [
    { t: 'ship', size: 2, label: 'Boucliers' },
    { t: 'gauge', field: 'hull' },
    { t: 'gauge', field: 'h2_fuel' },
    { t: 'gauge', field: 'qt_fuel' },
    { t: 'value', field: 'speed' },
    { t: 'value', field: 'qt_eta' },
    { t: 'graph', field: 'speed', size: 3 },
    { t: 'button', action: 'v_toggle_landing_system', label: 'Train' },
    { t: 'button', action: 'v_lights', label: 'Lumières' },
    { t: 'button', action: 'v_toggle_all_doors', label: 'Portes' },
    { t: 'button', action: 'v_toggle_all_doorlocks', label: 'Verrouiller' },
    { t: 'button', action: 'v_flightready', label: 'Prêt au vol' },
    { t: 'button', action: 'v_light_amplification_toggle', label: 'Ampli. lum.' },
  ]},
  { name: 'Puissance', widgets: [
    { t: 'pip', field: 'pwr_weapons' },
    { t: 'pip', field: 'pwr_shields' },
    { t: 'pip', field: 'pwr_engines' },
    { t: 'value', field: 'pwr_all' },
    { t: 'lamp', field: 'ann_shld' },
    { t: 'lamp', field: 'ann_misl' },
    { t: 'lamp', field: 'ann_pwr' },
    { t: 'lamp', field: 'ann_cool' },
    { t: 'graph', field: 'main_ms', size: 3 },
  ]},
  { name: 'Armes', widgets: [
    { t: 'value', field: 'wpn_ready_count' },
    { t: 'value', field: 'wpn_total_count' },
    { t: 'value', field: 'wpn_decoys' },
    { t: 'gauge', field: 'hull' },
    { t: 'value', field: 'qt_state' },
    { t: 'value', field: 'qt_dest', size: 2 },
    { t: 'value', field: 'qt_dist' },
    { t: 'value', field: 'qt_eta' },
    { t: 'button', action: 'v_eject', label: 'Éjecter' },
  ]},
]};

const norm = (l: unknown): DeckLayout => {
  const j = l as DeckLayout | null;
  const out: DeckLayout = j?.pages?.length
    ? { pages: j.pages.map((p) => ({ name: p.name || 'Page', widgets: p.widgets || [] })), device: j.device }
    : JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
  if (!out.device || !out.device.w || !out.device.h) out.device = { w: 390, h: 844 };
  // Migration placement libre : si un widget n'a pas de position (x, y), on range la page
  // une bonne fois (sans tassement ultérieur — les positions deviennent la vérité).
  for (const p of out.pages) if (p.widgets.some((w) => w.x == null || w.y == null)) reflowPage(p);
  return out;
};

/* Placement libre : chaque widget occupe (x = colonne 1-3, y = ligne) + taille (colonnes, lignes). */
const wSize = (w: Widget) => w.size || 1;
const wRows = (w: Widget) => w.h || ((w.t === 'gauge' || w.t === 'ship' || w.t === 'graph') ? 2 : 1);
function overlapsCell(w: Widget, x: number, y: number, others: Widget[]): boolean {
  return others.some((o) => o !== w && (o.y ?? 1) < y + wRows(w) && (o.y ?? 1) + wRows(o) > y
    && (o.x ?? 1) < x + wSize(w) && (o.x ?? 1) + wSize(o) > x);
}
function findFreeCell(widgets: Widget[], size: number, rows: number, from: Widget | null = null): { x: number; y: number } {
  for (let y = 1; y < 200; y++) {
    for (let x = 1; x <= 4 - size; x++) {
      if (!widgets.some((o) => o !== from && (o.y ?? 1) < y + rows && (o.y ?? 1) + wRows(o) > y
        && (o.x ?? 1) < x + size && (o.x ?? 1) + wSize(o) > x)) return { x, y };
    }
  }
  return { x: 1, y: 200 };
}
/** Range les widgets d'une page dans l'ordre du tableau, sans chevauchement (migration). */
function reflowPage(p: DeckPage) {
  const placed: Widget[] = [];
  for (const w of p.widgets) {
    const cell = findFreeCell(placed, wSize(w), wRows(w));
    w.x = cell.x; w.y = cell.y;
    placed.push(w);
  }
}

/* ------------------------------- styles ------------------------------- */
function injectStyles() {
  if (document.getElementById('deckcss')) return;
  const st = document.createElement('style');
  st.id = 'deckcss';
  st.textContent = `
#deck { position: fixed; inset: 0; background: #0b0e13; color: #d9e0e8; z-index: 90; display: flex; flex-direction: column;
  font: 500 14px/1.45 system-ui, 'Segoe UI', sans-serif; }
#deck .bar { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: #12161e; border-bottom: 1px solid #232a36; }
#deck .bar h2 { margin: 0; font-size: 14px; letter-spacing: .1em; text-transform: uppercase; }
#deck .bar .sp { flex: 1; }
#deck .btn2 { background: #181d27; border: 1px solid #232a36; color: #d9e0e8; border-radius: 8px; padding: 6px 12px; font-size: 13px; font-weight: 600; cursor: pointer; }
#deck .btn2:hover { border-color: #d1232a; }
#deck .btn2.on { border-color: #d1232a; color: #35b9c6; background: rgba(209,35,42,.12); }
#deck .body { flex: 1; display: flex; min-height: 0; }
#deck .left { width: 240px; overflow: auto; background: #0e1218; border-right: 1px solid #232a36; padding: 10px; }
#deck .main { flex: 1; overflow: auto; padding: 14px; }
#deck .right { width: 260px; overflow: auto; background: #0e1218; border-left: 1px solid #232a36; padding: 10px; }
#deck .pages-list button { display: block; width: 100%; text-align: left; background: none; border: 1px solid transparent;
  color: #d9e0e8; padding: 7px 10px; border-radius: 8px; cursor: pointer; font-size: 13px; }
#deck .pages-list button.on { background: #181d27; border-color: #232a36; }
#deck .pal button { display: block; width: 100%; margin-bottom: 6px; text-align: left; background: #181d27;
  border: 1px solid #232a36; color: #d9e0e8; padding: 9px 12px; border-radius: 10px; cursor: pointer; font-size: 13px; font-weight: 600; }
#deck .pal button:hover { border-color: #d1232a; }
#deck .grid { position: relative; display: block; width: 100%; min-height: 400px; }
/* Placement libre : le widget garde SA position (colonne + ligne + hauteur via --x/--y/--sy). Pas de flux qui tasse. */
#deck .w { position: absolute; display: flex; flex-direction: column; }
#deck .w { background: #12161e; border: 1px solid #232a36; border-radius: 12px; padding: 10px 12px; position: relative; min-height: 70px; user-select: none; }
#deck .w.sel { border-color: #d1232a; }
#deck .w .lbl { color: #7d8a9b; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
#deck .w .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
#deck .w .hbar { height: 5px; border-radius: 3px; background: #232a36; margin-top: 7px; overflow: hidden; }
#deck .w .hbar i { display: block; height: 100%; width: 0; background: #33d17a; border-radius: 3px; }
#deck .w.editing { border-style: dashed; border-color: rgba(53,185,198,.45); cursor: move; }
#deck .w.sel { box-shadow: 0 0 0 1px #d1232a; }
#deck .w.dragging { opacity: .85; box-shadow: 0 10px 30px rgba(0,0,0,.55); z-index: 10; }
#deck .delx { position: absolute; top: 5px; right: 5px; width: 22px; height: 22px; display: none; z-index: 6;
  background: rgba(224,52,58,.18); border: 1px solid rgba(224,52,58,.55); color: #ff9b9e; border-radius: 6px;
  font-size: 11px; cursor: pointer; align-items: center; justify-content: center; }
#deck .w.editing .delx { display: flex; }
#deck .rsz { position: absolute; right: 0; bottom: 0; width: 18px; height: 18px; display: none; z-index: 6; cursor: nwse-resize;
  background: linear-gradient(135deg, transparent 45%, rgba(53,185,198,.85) 45% 52%, transparent 52% 62%, rgba(53,185,198,.85) 62% 69%, transparent 69%); }
#deck .w.editing .rsz { display: block; }
#deck .ph { position: absolute; border: 2px dashed #35b9c6; border-radius: 12px; background: rgba(53,185,198,.07); }
#deck .ghost { position: fixed; z-index: 99; pointer-events: none; background: #12161e; border: 1px solid #d1232a;
  border-radius: 12px; opacity: .9; box-shadow: 0 10px 28px rgba(0,0,0,.55); display: flex; align-items: center;
  justify-content: center; color: #7d8a9b; font-size: 13px; font-weight: 600; }
#deck .w.act { cursor: pointer; }
#deck .act-badge { position: absolute; top: -10px; left: 10px; background: #181d27; border: 1px solid #232a36;
  color: #35b9c6; border-radius: 8px; padding: 1px 6px; font-size: 11px; z-index: 3; }
#deck .w.flash-ok { border-color: #33d17a !important; box-shadow: 0 0 10px rgba(51,209,122,.35); }
#deck .w.flash-err { border-color: #e0343a !important; box-shadow: 0 0 10px rgba(224,52,58,.35); }
#deck .preview-hint { color: #7d8a9b; font-size: 12px; margin: 0 0 10px; }
#deck .devbar { display: flex; align-items: center; gap: 6px; margin-bottom: 10px; flex-wrap: wrap; }
#deck .devbar select, #deck .devbar input { background: #0b0e13; color: #d9e0e8; border: 1px solid #232a36; border-radius: 8px; padding: 6px 8px; font-size: 12px; }
#deck .devbar input { width: 64px; }
#deck .devbar .dim { color: #7d8a9b; font-size: 12px; }
#deck .devwrap { width: fit-content; height: fit-content; }
#deck .device { background: #06080b; border: 2px solid #232a36; border-radius: 18px; padding: 10px; transform-origin: top left; }
#deck .device .dscreen { overflow: hidden; border: 0; border-radius: 10px; background: #0b0e13; padding: 8px; }
#deck .device .dscreen .grid { width: 100%; grid-template-columns: repeat(3, 1fr); }
#deck .device .dscreen::-webkit-scrollbar { width: 8px; }
#deck .device .dscreen::-webkit-scrollbar-thumb { background: #232a36; border-radius: 4px; }
#deck canvas { width: 100%; height: 100%; display: block; flex: 1; min-height: 0; }
#deck .w svg { flex: 1; min-height: 0; width: 100%; }
#deck .prop { margin-bottom: 10px; }
#deck .prop label { display: block; color: #7d8a9b; font-size: 11px; text-transform: uppercase; margin-bottom: 4px; }
#deck .prop select, #deck .prop input { width: 100%; background: #0b0e13; color: #d9e0e8; border: 1px solid #232a36; border-radius: 8px; padding: 8px; font-size: 13px; }
body.deck-noselect { user-select: none; }
#deck .acur { background: #181d27; border: 1px solid #232a36; border-left: 3px solid #35b9c6; border-radius: 8px; padding: 7px 10px; font-size: 12px; color: #7d8a9b; margin-bottom: 6px; }
#deck .acur b { color: #35b9c6; font-family: ui-monospace, monospace; }
#deck .apick input { width: 100%; background: #0b0e13; color: #d9e0e8; border: 1px solid #232a36; border-radius: 8px; padding: 8px; font-size: 13px; margin-bottom: 6px; }
#deck .alist { max-height: 340px; overflow: auto; border: 1px solid #232a36; border-radius: 8px; }
#deck .alist button { display: block; width: 100%; text-align: left; background: none; border: 0; border-bottom: 1px solid #1a2029; color: #d9e0e8; padding: 7px 10px; font-size: 12px; cursor: pointer; }
#deck .alist button:hover { background: #181d27; }
#deck .alist button.on { color: #35b9c6; background: #181d27; }
#deck .acat { padding: 5px 10px 3px; font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #7d8a9b; background: #0e1218; position: sticky; top: 0; }
`;
  document.head.append(st);
}

/* --------------------------- construction d'un widget (DOM stable + update) ---------------------------
   Chaque widget est construit UNE fois ; update(snap) ne modifie que ses valeurs internes.
   La grille n'est jamais reconstruite par la télémétrie. */
function buildWidget(w: Widget): { el: HTMLElement; update: (snap: TelSnapshot | null) => void } {
  const d = h('div', { class: 'w' });
  // Position via variables CSS (--x/--y/--s, posées par paintPreview) — jamais de style inline
  // gridColumn ici : un style inline écraserait la règle de placement libre.
  const vals = (snap: TelSnapshot | null) => (snap?.values || {}) as Record<string, any>;
  const mk = (cls: string, txt: string) => { const e = h('div', { class: cls }); e.textContent = txt; return e; };
  let update: (snap: TelSnapshot | null) => void = () => undefined;

  switch (w.t) {
    case 'gauge': {
      d.classList.add('gauge');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 62');
      const mkPath = (cls: string, stroke: string) => {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M 14 54 A 40 40 0 1 1 86 54');
        p.setAttribute('fill', 'none'); p.setAttribute('stroke-width', '9'); p.setAttribute('stroke-linecap', 'round');
        p.setAttribute('pathLength', '100'); p.setAttribute('stroke', stroke);
        if (cls) p.setAttribute('class', cls);
        return p;
      };
      svg.append(mkPath('', '#232a36'));
      const arc = mkPath('arc', '#33d17a'); arc.setAttribute('stroke-dasharray', '0 100'); svg.append(arc);
      const lbl = mk('lbl', w.label || fieldLabel(w.field)); const val = mk('val', '—');
      d.append(svg, lbl, val);
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
        arc.setAttribute('stroke-dasharray', (frac == null ? 0 : Math.round(frac * 100)) + ' 100');
        arc.setAttribute('stroke', frac == null ? '#7d8a9b' : frac < .15 ? '#e0343a' : frac < .35 ? '#e3a72f' : '#33d17a');
        val.textContent = f ? (f.text || '—') : '—';
      };
      break;
    }
    case 'bar': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)), mk('val', '—'), (() => { const b = h('div', { class: 'hbar' }); b.append(h('i')); return b; })());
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
      d.append(mk('lbl', w.label || fieldLabel(w.field)));
      const box = h('div', { style: 'display:flex;gap:3px;margin-top:6px' });
      d.append(box);
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        const n = f?.num != null ? Math.round(f.num) : null, max = f?.max != null ? Math.round(f.max) : null;
        clear(box);
        if (max) for (let i = 0; i < max; i++) box.append(h('i', { style: `flex:1;height:14px;border-radius:2px;background:${i < (n || 0) ? '#35b9c6' : '#232a36'}` }));
        else box.textContent = '—';
      };
      break;
    }
    case 'lamp': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)),
        h('div', { style: 'margin-top:8px' }, h('span', { class: 'lampdot', style: 'display:inline-block;width:18px;height:18px;border-radius:50%;background:#232a36' })),
        mk('val', '—'));
      const dot = d.querySelector('.lampdot') as HTMLElement, val = d.querySelector('.val') as HTMLElement;
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        const on = f?.on === true;
        dot.style.background = on ? '#e0343a' : '#232a36';
        dot.style.boxShadow = on ? '0 0 8px #e0343a' : 'none';
        val.textContent = f ? (f.text || (on ? 'alerte' : 'nominal')) : '—';
        val.style.fontSize = '13px'; val.style.color = on ? '#e0343a' : '#7d8a9b';
      };
      break;
    }
    case 'graph': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)));
      const cv = document.createElement('canvas'); cv.height = 70; d.append(cv);
      update = () => drawGraph(cv, (w.field && graphSamples.get(w.field)) || []);
      break;
    }
    case 'ship': {
      d.append(mk('lbl', w.label || 'Boucliers'));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 120 70'); svg.style.width = '100%';
      const rect = (x: number, y: number, w2: number, h2: number, fill: string) => {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', String(x)); r.setAttribute('y', String(y)); r.setAttribute('width', String(w2)); r.setAttribute('height', String(h2));
        r.setAttribute('rx', '3'); r.setAttribute('fill', fill); svg.append(r); return r;
      };
      rect(30, 10, 60, 50, '#181d27');
      const hull = svg.lastChild as SVGElement; hull.setAttribute('rx', '6'); hull.setAttribute('stroke', '#232a36');
      const fl = rect(20, 10, 9, 50, '#232a36'), fr = rect(91, 10, 9, 50, '#232a36');
      const ff = rect(30, 2, 60, 7, '#232a36'), fb = rect(30, 61, 60, 7, '#232a36');
      d.append(svg);
      update = (snap) => {
        const v = vals(snap);
        for (const [el, f] of [[fl, v.shield_left], [fr, v.shield_right], [ff, v.shield_front], [fb, v.shield_back]] as [SVGElement, any][]) {
          const frac = f?.frac;
          el.setAttribute('fill', frac == null ? '#232a36' : frac < .15 ? '#e0343a' : frac < .35 ? '#e3a72f' : '#33d17a');
        }
      };
      break;
    }
    case 'toggle': {
      // Interrupteur : affiche ON/OFF (état réel si un champ bool est relié, sinon état
      // interne basculé au clic) et déclenche action (ON) ou action2 (OFF) selon l'état.
      d.classList.add('toggle');
      d.append(mk('lbl', w.label || 'Toggle'), mk('val', '—'));
      const val = d.querySelector('.val') as HTMLElement;
      val.style.fontSize = '26px';
      let st = false;
      (d as any)._getToggle = () => st;
      (d as any)._setToggle = (v: boolean) => { st = v; };
      update = (snap) => {
        const f = w.field ? vals(snap)[w.field] : undefined;
        if (f) st = stateOn(f);
        val.textContent = st ? 'ON' : 'OFF';
        val.style.color = st ? '#33d17a' : '#e0343a';
      };
      break;
    }
    case 'button': {
      d.style.padding = '0'; d.style.border = '0'; d.style.background = 'none';
      const b = h('button', { class: 'btn2', style: 'width:100%;height:100%;min-height:52px' }, w.label || w.action || '?');
      d.append(b);
      break;
    }
  }
  return { el: d, update };
}

/** État ON/OFF d'un champ de télémétrie : bool natif, texte ON/true, ou nombre > 0. */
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

function fieldLabel(id?: string): string {
  if (!id) return '—';
  const meta = FIELDS_CACHE.find((f) => f.id === id); return meta ? (meta.long_label || meta.label) : (id || '—');
}

/* graphes : échantillonnage continu par champ */
const graphSamples = new Map<string, number[]>();
function sampleGraphs(snap: TelSnapshot | null) {
  const v = (snap?.values || {}) as Record<string, any>;
  for (const w of layout.pages[curPage]?.widgets || []) {
    if (w.t !== 'graph' || !w.field) continue;
    const f = w.field ? v[w.field] : undefined;
    if (f?.num != null) {
      const arr = graphSamples.get(w.field) || [];
      arr.push(f.num); if (arr.length > 90) arr.shift();
      graphSamples.set(w.field, arr);
    }
  }
}
function drawGraph(cv: HTMLCanvasElement, samples: number[]) {
  const ctx = cv.getContext('2d'); if (!ctx) return;
  const W = cv.clientWidth || 300, H = cv.clientHeight || 70;
  cv.width = W * devicePixelRatio; cv.height = H * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (samples.length < 2) return;
  const min = Math.min(...samples), max = Math.max(...samples), rng = (max - min) || 1;
  ctx.strokeStyle = '#232a36'; ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
  ctx.strokeStyle = '#35b9c6'; ctx.lineWidth = 2; ctx.beginPath();
  samples.forEach((s, i) => {
    const x = i / (samples.length - 1) * (W - 4) + 2;
    const y = H - 6 - (s - min) / rng * (H - 12);
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  });
  ctx.stroke(); ctx.lineWidth = 1;
}


/* --------------------------- sélecteur d'actions avec recherche ---------------------------
   191 actions du jeu : un <select> simple est illisible. Un champ de recherche filtre
   la liste en direct (nom + catégorie). */
function buildActionPicker(onPick: (name: string) => void, current?: string): HTMLElement {
  const wrap = h('div', { class: 'apick' });
  const cur = h('div', { class: 'acur' });
  const paintCur = () => {
    clear(cur);
    if (current) cur.append('⚡ Action actuelle : ', h('b', {}, current));
    else cur.append('Aucune action — widget indicatif');
  };
  paintCur();
  const input = h('input', { type: 'search', placeholder: '🔍 Rechercher une action…' }) as HTMLInputElement;
  const list = h('div', { class: 'alist' });
  const renderList = () => {
    clear(list);
    const q = input.value.trim().toLowerCase();
    const cats = new Map<string, { name: string }[]>();
    for (const a of ACTIONS_CACHE) {
      if (q && !a.name.toLowerCase().includes(q) && !a.category.toLowerCase().includes(q)) continue;
      if (!cats.has(a.category)) cats.set(a.category, []);
      cats.get(a.category)!.push(a);
    }
    for (const [cat, items] of [...cats.entries()].sort()) {
      list.append(h('div', { class: 'acat' }, cat));
      for (const a of items) {
        const b = h('button', { type: 'button', class: current === a.name ? 'on' : '' }, a.name);
        b.addEventListener('click', () => { current = a.name; onPick(a.name); markSel(a.name); paintCur(); });
        list.append(b);
      }
    }
    if (!list.children.length) list.append(h('p', { class: 'preview-hint' }, 'Aucune action trouvée.'));
  };
  const markSel = (name: string) => {
    for (const b of [...list.querySelectorAll('button')]) b.classList.toggle('on', b.textContent === name);
  };
  input.addEventListener('input', renderList);
  renderList();
  wrap.append(cur, input, list);
  return wrap;
}


/* --------------------------- sélecteur de champs avec recherche --------------------------- */
function buildFieldPicker(onPick: (id: string) => void, current?: string, withNone = false): HTMLElement {
  const wrap = h('div', { class: 'apick' });
  const cur = h('div', { class: 'acur' });
  const paintCur = () => {
    clear(cur);
    if (current) cur.append('Relié à : ', h('b', {}, fieldLabel(current)), ' ', h('span', { style: 'opacity:.7' }, '(' + current + ')'));
    else cur.append('Aucun champ — état interne / valeur « — »');
  };
  paintCur();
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
        const b = h('button', { type: 'button', class: current === f.id ? 'on' : '', 'data-fid': f.id }, (f.long_label || f.label) + (f.unit ? ' (' + f.unit + ')' : ''));
        b.addEventListener('click', () => { current = f.id; onPick(f.id); markSel(f.id); paintCur(); });
        list.append(b);
      }
    }
    if (!list.children.length) list.append(h('p', { class: 'preview-hint' }, 'Aucun champ trouvé.'));
  };
  const markSel = (id: string) => {
    for (const b of [...list.querySelectorAll('button')] as HTMLElement[]) b.classList.toggle('on', b.dataset.fid === id);
  };
  input.addEventListener('input', renderList);
  renderList();
  wrap.append(cur, input, list);
  return wrap;
}

/* ------------------------------- état + UI ------------------------------- */
let layout: DeckLayout = norm(loadHubLayout());
let curPage = 0;
let selected: number | null = null;
let editMode = false; // mode édition à la Windows 8 : déplacer/redimensionner/supprimer
let FIELDS_CACHE: TelFieldMeta[] = [];
let ACTIONS_CACHE: { name: string; category: string; holdable: boolean }[] = [];
let cleanupFns: (() => void)[] = [];
/* Préréglages d'appareils pour l'aperçu (largeur × hauteur CSS en px, stockés dans le layout). */
const DEVICE_PRESETS: { name: string; w: number; h: number }[] = [
  { name: 'iPhone (390×844)', w: 390, h: 844 },
  { name: 'iPhone Pro Max (430×932)', w: 430, h: 932 },
  { name: 'Android classique (360×800)', w: 360, h: 800 },
  { name: 'Android grand (412×915)', w: 412, h: 915 },
  { name: 'iPad (820×1180)', w: 820, h: 1180 },
  { name: 'iPad Pro (1024×1366)', w: 1024, h: 1366 },
];

export function openDeckEditor(): void {
  injectStyles();
  const root = document.createElement('div');
  root.id = 'deck';
  document.body.append(root);
  document.body.style.overflow = 'hidden';

  let built: { el: HTMLElement; update: (snap: TelSnapshot | null) => void; w: Widget }[] = [];
  let dragJustNow = false; // évite qu'un relâchement de drag déclenche l'action du widget

  const close = () => {
    root.remove(); document.body.style.overflow = '';
    cleanupFns.forEach((f) => f()); cleanupFns = [];
    saveHubLayout(layout);
  };

  /* Télémétrie : met à jour les valeurs internes des widgets existants. Ne reconstruit JAMAIS la grille. */
  const onTel = (e: Event) => {
    if (!root.isConnected) return;
    const snap = (e as CustomEvent<TelSnapshot>).detail;
    sampleGraphs(snap);
    for (const b of built) b.update(snap);
  };
  window.addEventListener('aterre-telemetry', onTel);
  cleanupFns.push(() => window.removeEventListener('aterre-telemetry', onTel));
  void Tel.catalog().then((f) => { FIELDS_CACHE = f; paintPreview(); paintProps(); });
  void Tel.actions().then((a) => { ACTIONS_CACHE = a; paintProps(); });

  /* barre */
  const savedMsg = h('span', { style: 'color:#33d17a;font-size:12px;display:none' }, '✓ poussé au hub');
  const editBtn = h('button', { class: 'btn2', type: 'button', title: 'Mode édition : déplacer, redimensionner, supprimer les tuiles' }, '✏️ Édition');
  const tidyBtn = h('button', { class: 'btn2', type: 'button', title: 'Ranger toutes les tuiles proprement (comble les trous)' }, '🧹 Ranger');
  let tidyArmed = 0;
  tidyBtn.addEventListener('click', () => {
    if (Date.now() - tidyArmed > 3000) {
      tidyArmed = Date.now();
      tidyBtn.textContent = '🧹 Confirmer ?';
      tidyBtn.classList.add('on');
      window.setTimeout(() => { tidyArmed = 0; tidyBtn.textContent = '🧹 Ranger'; tidyBtn.classList.remove('on'); }, 3000);
      return;
    }
    tidyArmed = 0; tidyBtn.textContent = '🧹 Ranger'; tidyBtn.classList.remove('on');
    reflowPage(layout.pages[curPage]);
    paintAll();
  });
  editBtn.addEventListener('click', () => {
    editMode = !editMode;
    editBtn.classList.toggle('on', editMode);
    editBtn.textContent = editMode ? '✓ Quitter l’édition' : '✏️ Édition';
    paintPreview();
  });
  const bar = h('div', { class: 'bar' },
    h('h2', {}, '✈ Éditeur du tableau de bord mobile'),
    editBtn, tidyBtn,
    savedMsg,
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
        layout.pages.push({ name, widgets: [] }); curPage = layout.pages.length - 1; paintAll();
      } }, '+ Page'),
      h('button', { class: 'btn2', type: 'button', onclick: () => {
        const name = window.prompt('Nouveau nom :', layout.pages[curPage]?.name || ''); if (!name) return;
        layout.pages[curPage].name = name; paintAll();
      } }, '✎'),
      h('button', { class: 'btn2', type: 'button', onclick: () => {
        if (layout.pages.length <= 1) { window.alert('Il faut au moins une page.'); return; }
        if (!window.confirm('Supprimer « ' + layout.pages[curPage].name + ' » ?')) return;
        layout.pages.splice(curPage, 1); curPage = 0; paintAll();
      } }, '🗑'),
    ),
    h('p', { class: 'preview-hint', style: 'margin-top:16px' }, 'Widgets — clic pour ajouter'),
    (() => {
      const pal = h('div', { class: 'pal' });
      for (const p of WIDGET_TYPES) {
        pal.append(h('button', { type: 'button', onclick: () => {
          const w: Widget = p.t === 'button' ? { t: 'button', action: 'v_lights', label: 'Lumières' } : p.t === 'toggle' ? { t: p.t, action: 'v_power_set_shields_on', action2: 'v_power_set_shields_off', label: 'Toggle' } : { t: p.t, field: defaultFieldFor(p.t), size: 1 };
          if (p.t === 'ship' || p.t === 'graph') w.size = 2;
          const cell = findFreeCell(layout.pages[curPage].widgets, wSize(w), wRows(w));
          w.x = cell.x; w.y = cell.y;
          layout.pages[curPage].widgets.push(w);
          selected = layout.pages[curPage].widgets.length - 1;
          paintAll();
        } }, p.label));
      }
      return pal;
    })(),
  );

  /* zone centrale : cadre appareil (proportions conservées, mis à l'échelle SANS scroll) + grille */
  const grid = h('div', { class: 'grid' });
  const screen = h('div', { class: 'dscreen' }, grid);
  const device = h('div', { class: 'device' }, screen);
  const deviceWrap = h('div', { class: 'devwrap' }, device);
  let deviceScale = 1; // échelle appliquée au cadre (le drag en tient compte)
  const devSel = h('select') as HTMLSelectElement;
  const devW = h('input', { type: 'number', min: '240', max: '1600', title: 'Largeur logique en px' }) as HTMLInputElement;
  const devH = h('input', { type: 'number', min: '320', max: '2160', title: 'Hauteur logique en px' }) as HTMLInputElement;
  const applyDevice = (w: number, hh: number) => {
    layout.device = { w, h: hh };
    DEVICE_W = w;
    screen.style.width = w + 'px';
    screen.style.height = hh + 'px';
    devW.value = String(w); devH.value = String(hh);
    fitDevice();
    paintPreview();
  };
  // Met le cadre à l'échelle pour tenir DANS la zone disponible, sans scroll ni déformation.
  function fitDevice() {
    const w = layout.device?.w || 390, hh = layout.device?.h || 844;
    const availW = Math.max(200, main.clientWidth - 40);
    const availH = Math.max(200, main.clientHeight - 90);
    deviceScale = Math.min(availW / (w + 24), availH / (hh + 24), 1.6);
    device.style.transform = 'scale(' + deviceScale + ')';
    // Le wrapper occupe la taille RÉELLE (échelonnée) : zéro scroll de la zone centrale.
    deviceWrap.style.width = (w + 24) * deviceScale + 'px';
    deviceWrap.style.height = (hh + 24) * deviceScale + 'px';
    deviceWrap.style.marginLeft = Math.max(0, (availW - (w + 24) * deviceScale) / 2) + 'px';
  }
  const ro = new ResizeObserver(() => { fitDevice(); paintPreview(); });
  ro.observe(document.body);
  cleanupFns.push(() => ro.disconnect());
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
  const devbar = h('div', { class: 'devbar' },
    h('span', { class: 'dim' }, '📱 Proportions de ton écran :'),
    devSel, devW, h('span', { class: 'dim' }, '×'), devH, h('span', { class: 'dim' }, 'px (logique)'));
  const main = h('div', { class: 'main' },
    h('p', { class: 'preview-hint' }, 'Aperçu en direct aux proportions de ton appareil. Mode ✏️ Édition : glisse une tuile pour la déplacer (les autres ne bougent pas), coin ⇲ pour la redimensionner, ✕ pour supprimer. Hors édition, un clic sur une tuile ouvre ses réglages.'),
    devbar, deviceWrap);

  /* colonne propriétés */
  const props = h('div', { class: 'right' });
  root.append(bar, h('div', { class: 'body' }, left, main, props));

  function defaultFieldFor(t: string): string {
    if (t === 'pip') return 'pwr_weapons';
    if (t === 'lamp') return 'ann_shld';
    return 'hull';
  }

  /* Positionne un widget en absolu : mêmes métriques que le mobile (ROW_H fixe). */
  function positionWidget(d: HTMLElement, w: Widget) {
    const cellW = cellWc();
    const size = wSize(w), sy = wRows(w);
    d.style.left = ((w.x ?? 1) - 1) * (cellW + GAP) + 'px';
    d.style.top = ((w.y ?? 1) - 1) * (ROW_H + GAP) + 'px';
    d.style.width = size * cellW + (size - 1) * GAP + 'px';
    d.style.height = sy * ROW_H + (sy - 1) * GAP + 'px';
  }
  function paintAll() { paintPages(); paintPreview(); paintProps(); saveHubLayout(layout); }
  function paintPages() {
    clear(pagesList);
    layout.pages.forEach((p, i) => {
      pagesList.append(h('button', { class: i === curPage ? 'on' : '', type: 'button', onclick: () => { curPage = i; selected = null; paintAll(); } }, p.name + ' (' + p.widgets.length + ')'));
    });
  }

  /* ------------- déplacement / redimensionnement à la Windows 8 -------------
     En mode édition : glisse la tuile ENTIÈRE (elle se déplace en direct, magnétisée
     sur la grille, les autres ne bougent pas) ; coin ⇲ = redimensionnement en direct.
     Hors édition : un clic sur la tuile ouvre ses réglages. */
  function startMove(e: PointerEvent, d: HTMLElement, idx: number) {
    e.preventDefault();
    const startX = e.clientX, startY = e.clientY;
    const w0 = layout.pages[curPage].widgets[idx];
    let moved = false;
    let nx = w0.x ?? 1, ny = w0.y ?? 1;
    d.classList.add('dragging');
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) / (deviceScale || 1) < 6) return;
      moved = true;
      // Auto-scroll quand on approche du bord haut/bas de l'écran du cadre.
      const sr = screen.getBoundingClientRect();
      if (ev.clientY > sr.bottom - 48) screen.scrollTop += 10;
      else if (ev.clientY < sr.top + 48) screen.scrollTop -= 10;
      // La tuile suit le POINTEUR : centre-X sous le curseur, coin haut ~20px au-dessus.
      const gr = grid.getBoundingClientRect();
      const k = deviceScale || 1;
      const cellW = cellWc();
      const lx = (ev.clientX - gr.left) / k;
      const ly = (ev.clientY - gr.top) / k + screen.scrollTop;
      nx = Math.min(NCOLS - wSize(w0) + 1, Math.max(1, Math.round((lx - cellW / 2) / (cellW + GAP)) + 1));
      ny = Math.max(1, Math.floor((ly - 20) / (ROW_H + GAP)) + 1);
      positionWidget(d, { ...w0, x: nx, y: ny });
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      d.classList.remove('dragging');
      if (moved) {
        if (nx !== w0.x || ny !== w0.y) {
          w0.x = nx; w0.y = ny;
          dragJustNow = true;
          window.setTimeout(() => { dragJustNow = false; }, 350);
        }
        paintAll();
      } else {
        positionWidget(d, w0); // clic sans mouvement : rien ne change
      }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  function startResize(e: PointerEvent, d: HTMLElement, w: Widget) {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX, startY = e.clientY;
    const k = deviceScale || 1;
    const baseW = d.offsetWidth, baseH = d.offsetHeight;
    let moved = false;
    d.classList.add('dragging');
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / k, dy = (ev.clientY - startY) / k;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 6) return;
      moved = true;
      const cellW = cellWc();
      w.size = Math.min(NCOLS, Math.max(1, Math.round((baseW + dx + GAP) / (cellW + GAP))));
      w.h = Math.min(6, Math.max(1, Math.round((baseH + dy + GAP) / (ROW_H + GAP))));
      positionWidget(d, w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      d.classList.remove('dragging');
      if (moved) {
        dragJustNow = true;
        window.setTimeout(() => { dragJustNow = false; }, 350);
      }
      paintAll();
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
    // Fond : cases subtiles visibles en mode édition (comme le start screen de Windows 8).
    // En édition : l'écran du cadre DÉFILE (on peut poser sous la ligne de flottaison)
    // et la grille fait la hauteur nécessaire pour toutes les tuiles.
    screen.style.overflowY = editMode ? 'auto' : 'hidden';
    let maxRow = 1;
    for (const w of page.widgets) maxRow = Math.max(maxRow, (w.y ?? 1) + wRows(w) - 1);
    grid.style.minHeight = Math.max(maxRow, 9) * (ROW_H + GAP) + 'px';
    const cellW = cellWc();
    grid.style.backgroundImage = editMode
      ? 'repeating-linear-gradient(to right, rgba(53,185,198,.14) 0 1px, transparent 1px ' + (cellW + GAP) + 'px),'
        + 'repeating-linear-gradient(to bottom, rgba(53,185,198,.14) 0 1px, transparent 1px ' + (ROW_H + GAP) + 'px)'
      : 'none';
    page.widgets.forEach((w, i) => {
      const bw = buildWidget(w);
      const d = bw.el;
      if (i === selected) d.classList.add('sel');
      if (editMode) d.classList.add('editing');
      d.dataset.idx = String(i);
      // Placement libre : position absolue calculée (mêmes métriques que le mobile).
      positionWidget(d, w);
      // Widget interactif : badge ⚡. Le déclenchement se teste sur le mobile ;
      // sur PC, un clic ouvre les réglages de la tuile (demande utilisateur).
      if (w.action || w.action2) {
        if (w.t !== 'button') {
          d.classList.add('act');
          const title = w.t === 'toggle'
            ? 'Toggle : ' + (w.action || '?') + ' / ' + (w.action2 || '?')
            : 'Action au clic : ' + (w.action || '?');
          d.append(h('span', { class: 'act-badge', title }, '⚡'));
        }
      }
      if (editMode) {
        // Suppression : petite croix DANS la tuile (ne déborde plus).
        const delx = h('button', { class: 'delx', type: 'button', title: 'Supprimer cette tuile' }, '✕');
        delx.addEventListener('click', (e) => {
          e.stopPropagation();
          page.widgets.splice(i, 1); selected = null; paintAll();
        });
        d.append(delx);
        // Redimensionnement : coin bas-droit, glisser (magnétisme sur la grille).
        const rsz = h('div', { class: 'rsz', title: 'Glisser pour redimensionner' });
        rsz.addEventListener('pointerdown', (e) => startResize(e, d, w));
        d.append(rsz);
      }
      // Déplacement : TOUTE la tuile est la poignée (mode édition), comme Windows 8.
      d.addEventListener('pointerdown', (e) => {
        if (!editMode || e.button !== 0) return;
        if ((e.target as HTMLElement).closest('.delx, .rsz')) return;
        startMove(e, d, i);
      });
      // Clic simple = sélection + réglages (les deux modes).
      d.addEventListener('click', (e) => {
        if (dragJustNow) return;
        if ((e.target as HTMLElement).closest('.delx, .rsz')) return;
        selected = i; paintPreview(); paintProps();
      });
      grid.append(d);
      built.push({ ...bw, w });
    });
    for (const b of built) b.update(snap);
    if (!page.widgets.length) grid.append(h('p', { class: 'preview-hint' }, 'Page vide : ajoute des widgets depuis la palette à gauche.'));
  }

  function paintProps() {
    clear(props);
    const w = selected != null ? layout.pages[curPage].widgets[selected] : null;
    if (!w) { props.append(h('p', { class: 'preview-hint' }, 'Sélectionne un widget pour éditer ses propriétés.')); return; }
    props.append(h('p', { class: 'preview-hint' }, 'Widget « ' + w.t + ' »'));
    if (w.t === 'button') {
      const picker = buildActionPicker((name) => { w.action = name; paintPreview(); saveHubLayout(layout); }, w.action);
      props.append(h('div', { class: 'prop' }, h('label', {}, 'Action du jeu (recherche)'), picker));
    } else if (w.t !== 'ship') {
      if (w.t === 'toggle') {
        const none = h('button', { class: 'btn2', type: 'button', style: 'margin-bottom:6px' },
          w.field ? 'Revenir à l’état interne (retirer ' + w.field + ')' : 'État interne (aucun champ)');
        none.addEventListener('click', () => { w.field = undefined; paintPreview(); paintProps(); saveHubLayout(layout); });
        props.append(h('div', { class: 'prop' }, h('label', {}, 'Source de l’état ON/OFF'), none));
      }
      const fpick = buildFieldPicker((id) => { w.field = id; paintPreview(); saveHubLayout(layout); }, w.field);
      props.append(h('div', { class: 'prop' }, h('label', {}, 'Champ de télémétrie (recherche)'), fpick));
    }
    const lab = h('input', { type: 'text', placeholder: 'Libellé personnalisé (optionnel)', value: w.label || '' });
    lab.addEventListener('change', () => { w.label = lab.value || undefined; paintPreview(); saveHubLayout(layout); });
    props.append(h('div', { class: 'prop' }, h('label', {}, 'Libellé'), lab));
    const sizeSel = h('select');
    for (const s of [1, 2, 3]) sizeSel.append(h('option', { value: String(s), selected: (w.size || 1) === s }, s === 1 ? '1 colonne' : s === 2 ? '2 colonnes' : '3 colonnes (pleine largeur)'));
    sizeSel.addEventListener('change', () => { w.size = Number(sizeSel.value); paintPreview(); saveHubLayout(layout); });
    props.append(h('div', { class: 'prop' }, h('label', {}, 'Taille'), sizeSel));
    if (w.t === 'toggle') {
      // Toggle : action d'activation + action de désactivation.
      const noneOn = h('button', { class: 'btn2', type: 'button', style: 'margin-bottom:6px' },
        w.action ? 'Retirer (' + w.action + ')' : 'Aucune action ON');
      noneOn.addEventListener('click', () => { w.action = undefined; paintPreview(); paintProps(); saveHubLayout(layout); });
      const pickOn = buildActionPicker((name) => { w.action = name; paintPreview(); saveHubLayout(layout); }, w.action);
      props.append(h('div', { class: 'prop' }, h('label', {}, '⚡ Action ON (activation)'), noneOn, pickOn));
      const noneOff = h('button', { class: 'btn2', type: 'button', style: 'margin-bottom:6px' },
        w.action2 ? 'Retirer (' + w.action2 + ')' : 'Aucune action OFF');
      noneOff.addEventListener('click', () => { w.action2 = undefined; paintPreview(); paintProps(); saveHubLayout(layout); });
      const pickOff = buildActionPicker((name) => { w.action2 = name; paintPreview(); saveHubLayout(layout); }, w.action2);
      props.append(h('div', { class: 'prop' }, h('label', {}, '⚡ Action OFF (désactivation)'), noneOff, pickOff));
    } else if (w.t !== 'button') {
      // Action optionnelle au clic : tout widget (jauge, valeur, lampe…) peut aussi déclencher.
      const none = h('button', { class: 'btn2', type: 'button', style: 'margin-bottom:6px' },
        w.action ? 'Retirer l’action (' + w.action + ')' : 'Aucune action (widget indicatif)');
      none.addEventListener('click', () => { w.action = undefined; paintPreview(); paintProps(); saveHubLayout(layout); });
      const picker = buildActionPicker((name) => { w.action = name; paintPreview(); saveHubLayout(layout); }, w.action);
      props.append(h('div', { class: 'prop' }, h('label', {}, '⚡ Action au clic (optionnel)'), none, picker));
    }
  }

  applyDevice(layout.device?.w || 390, layout.device?.h || 844);
  paintAll();
}
