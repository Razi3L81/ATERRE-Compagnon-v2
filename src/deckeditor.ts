/* Éditeur du tableau de bord mobile (clé en main) — plein écran dans le compagnon.
   Construis tes pages de cockpit clic & drop : widgets graphiques (jauges arc, barres, valeurs,
   pips, lampes, graphes temps réel, hologramme vaisseau, boutons d'actions SDK).
   Le layout est stocké dans le localStorage du PC et poussé au hub : tous les écrans
   appairés (téléphone, tablette…) affichent les mêmes pages en direct.

   Partagé avec le mobile (mobile_page.rs) : même schéma de layout —
   { pages: [{ name, widgets: [{ t, field?, action?, label?, size? }] }] } */

import { invoke } from '@tauri-apps/api/core';
import { lastTelemetry, Tel, type TelFieldMeta, type TelSnapshot } from './telemetry';
import { clear, h } from './util';
import { loadHubLayout, saveHubLayout } from './hub';

interface Widget { t: string; field?: string; action?: string; label?: string; size?: number }
interface DeckPage { name: string; widgets: Widget[] }
interface DeckLayout { pages: DeckPage[] }

const WIDGET_TYPES: { t: string; label: string }[] = [
  { t: 'gauge', label: 'Jauge' }, { t: 'bar', label: 'Barre' }, { t: 'value', label: 'Valeur' },
  { t: 'pip', label: 'Pips' }, { t: 'lamp', label: 'Lampe' }, { t: 'graph', label: 'Graphe' },
  { t: 'ship', label: 'Vaisseau' }, { t: 'button', label: 'Bouton' },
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

const F = (w: Widget, v: Record<string, any>) => (w.field ? v[w.field] : undefined);

const norm = (l: unknown): DeckLayout => {
  const j = l as DeckLayout | null;
  if (j?.pages?.length) return { pages: j.pages.map((p) => ({ name: p.name || 'Page', widgets: p.widgets || [] })) };
  return JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
};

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
#deck .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; max-width: 760px; }
#deck .w { background: #12161e; border: 1px solid #232a36; border-radius: 12px; padding: 10px 12px; position: relative; min-height: 70px; cursor: grab; user-select: none; }
#deck .w:active { cursor: grabbing; }
#deck .w.sel { border-color: #d1232a; }
#deck .w .lbl { color: #7d8a9b; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
#deck .w .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
#deck .w .bar { height: 5px; border-radius: 3px; background: #232a36; margin-top: 7px; overflow: hidden; }
#deck .w .bar i { display: block; height: 100%; width: 0; background: #33d17a; border-radius: 3px; }
#deck .w .wtools { position: absolute; top: -12px; right: 6px; display: none; gap: 4px; z-index: 3; }
#deck .w:hover .wtools, #deck .w.sel .wtools { display: flex; }
#deck .w .wtools button { background: #181d27; border: 1px solid #232a36; color: #d9e0e8; border-radius: 6px; padding: 2px 8px; font-size: 12px; cursor: pointer; }
#deck .w.dragging { opacity: .45; outline: 2px dashed #d1232a; }
#deck .w.droptarget { outline: 2px solid #35b9c6; outline-offset: 2px; }
#deck .w.act { cursor: pointer; }
#deck .act-badge { position: absolute; top: -10px; left: 10px; background: #181d27; border: 1px solid #232a36;
  color: #35b9c6; border-radius: 8px; padding: 1px 6px; font-size: 11px; z-index: 3; }
#deck .preview-hint { color: #7d8a9b; font-size: 12px; margin: 0 0 10px; }
#deck canvas { width: 100%; display: block; }
#deck .prop { margin-bottom: 10px; }
#deck .prop label { display: block; color: #7d8a9b; font-size: 11px; text-transform: uppercase; margin-bottom: 4px; }
#deck .prop select, #deck .prop input { width: 100%; background: #0b0e13; color: #d9e0e8; border: 1px solid #232a36; border-radius: 8px; padding: 8px; font-size: 13px; }
`;
  document.head.append(st);
}

/* ------------------------------- rendu d'un widget (preview live) ------------------------------- */
function renderWidgetPreview(d: HTMLElement, w: Widget, snap: TelSnapshot | null) {
  clear(d);
  const v = (snap?.values || {}) as Record<string, any>;
  d.style.gridColumn = 'span ' + (w.size || 1);
  const mk = (cls: string, txt: string) => { const e = h('div', { class: cls }); e.textContent = txt; return e; };
  switch (w.t) {
    case 'gauge': {
      d.classList.add('gauge');
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 100 62');
      for (const cls of ['bg', 'arc']) {
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', 'M 14 54 A 40 40 0 1 1 86 54');
        p.setAttribute('fill', 'none'); p.setAttribute('stroke-width', '9'); p.setAttribute('stroke-linecap', 'round');
        p.setAttribute('pathLength', '100');
        if (cls === 'bg') { p.setAttribute('stroke', '#232a36'); } else { p.setAttribute('class', 'arc'); p.setAttribute('stroke', '#33d17a'); p.setAttribute('stroke-dasharray', '0 100'); }
        svg.append(p);
      }
      d.append(svg, mk('lbl', w.label || fieldLabel(w.field)), mk('val', '—'));
      const f = F(w, v);
      const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
      (d.querySelector('.arc') as SVGElement).setAttribute('stroke-dasharray', (frac == null ? 0 : Math.round(frac * 100)) + ' 100');
      (d.querySelector('.arc') as SVGElement).setAttribute('stroke', frac == null ? '#7d8a9b' : frac < .15 ? '#e0343a' : frac < .35 ? '#e3a72f' : '#33d17a');
      (d.querySelector('.val') as HTMLElement).textContent = f ? (f.text || '—') : '—';
      break;
    }
    case 'bar': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)), mk('val', '—'), (() => { const b = h('div', { class: 'bar' }); b.append(h('i')); return b; })());
      const f = F(w, v);
      const frac = f?.frac != null ? Math.max(0, Math.min(1, f.frac)) : null;
      (d.querySelector('.bar i') as HTMLElement).style.width = (frac == null ? 0 : Math.round(frac * 100)) + '%';
      (d.querySelector('.val') as HTMLElement).textContent = f ? (f.text || '—') : '—';
      break;
    }
    case 'value': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)), mk('val', F(w, v) ? (F(w, v).text ?? String(F(w, v).num ?? '—')) : '—'));
      break;
    }
    case 'pip': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)));
      const box = h('div', { style: 'display:flex;gap:3px;margin-top:6px' });
      const f = F(w, v);
      const n = f?.num != null ? Math.round(f.num) : null, max = f?.max != null ? Math.round(f.max) : null;
      if (max) for (let i = 0; i < max; i++) box.append(h('i', { style: `flex:1;height:14px;border-radius:2px;background:${i < (n || 0) ? '#35b9c6' : '#232a36'}` }));
      else box.textContent = '—';
      d.append(box);
      break;
    }
    case 'lamp': {
      const f = F(w, v);
      const on = f?.on === true;
      d.append(mk('lbl', w.label || fieldLabel(w.field)),
        h('div', { style: 'margin-top:8px' }, h('span', { style: `display:inline-block;width:18px;height:18px;border-radius:50%;background:${on ? '#e0343a' : '#232a36'};box-shadow:${on ? '0 0 8px #e0343a' : 'none'}` })),
        mk('val', f ? (f.text || (on ? 'alerte' : 'nominal')) : '—'));
      const tv = d.querySelector('.val') as HTMLElement; tv.style.fontSize = '13px'; tv.style.color = on ? '#e0343a' : '#7d8a9b';
      break;
    }
    case 'graph': {
      d.append(mk('lbl', w.label || fieldLabel(w.field)));
      const cv = document.createElement('canvas'); cv.height = 70; d.append(cv);
      drawGraph(cv, (w.field && graphSamples.get(w.field)) || []);
      break;
    }
    case 'ship': {
      d.append(mk('lbl', w.label || 'Boucliers'));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 120 70');
      svg.style.width = '100%';
      const face = (x: number, y: number, w2: number, h2: number, f: any) => {
        const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        r.setAttribute('x', String(x)); r.setAttribute('y', String(y)); r.setAttribute('width', String(w2)); r.setAttribute('height', String(h2)); r.setAttribute('rx', '3');
        const frac = f?.frac;
        r.setAttribute('fill', frac == null ? '#232a36' : frac < .15 ? '#e0343a' : frac < .35 ? '#e3a72f' : '#33d17a');
        svg.append(r);
      };
      face(30, 10, 60, 50, null);
      const ship = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      ship.setAttribute('x', '30'); ship.setAttribute('y', '10'); ship.setAttribute('width', '60'); ship.setAttribute('height', '50');
      ship.setAttribute('rx', '6'); ship.setAttribute('fill', '#181d27'); ship.setAttribute('stroke', '#232a36'); svg.append(ship);
      face(20, 10, 9, 50, v.shield_left); face(91, 10, 9, 50, v.shield_right);
      face(30, 2, 60, 7, v.shield_front); face(30, 61, 60, 7, v.shield_back);
      d.append(svg);
      break;
    }
    case 'button': {
      d.style.padding = '0'; d.style.border = '0'; d.style.background = 'none';
      d.append(h('button', { class: 'btn2', style: 'width:100%;min-height:52px' }, w.label || w.action || '?'));
      break;
    }
  }
}

function fieldLabel(id?: string): string {
  if (!id) return '—';
  const meta = FIELDS_CACHE.find((f) => f.id === id); return meta ? (meta.long_label || meta.label) : (id || '—');
}

/* graphes : échantillonnage continu par champ */
const graphSamples = new Map<string, number[]>();
function sampleGraphs(snap: TelSnapshot | null) {
  const v = (snap?.values || {}) as Record<string, any>;
  for (const w of layout.pages[curPage].widgets) {
    if (w.t !== 'graph' || !w.field) continue;
    const f = F(w, v);
    if (f?.num != null) {
      const arr = graphSamples.get(w.field) || [];
      arr.push(f.num); if (arr.length > 90) arr.shift();
      graphSamples.set(w.field, arr);
    }
  }
}
function drawGraph(cv: HTMLCanvasElement, samples: number[]) {
  const ctx = cv.getContext('2d'); if (!ctx) return;
  const W = cv.clientWidth || 300, H = 70;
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

/* ------------------------------- état + UI ------------------------------- */
let layout: DeckLayout = norm(loadHubLayout());
let curPage = 0;
let selected: number | null = null;
let FIELDS_CACHE: TelFieldMeta[] = [];
let ACTIONS_CACHE: { name: string; category: string; holdable: boolean }[] = [];
let cleanupFns: (() => void)[] = [];

export function openDeckEditor(): void {
  injectStyles();
  const root = document.createElement('div');
  root.id = 'deck';
  document.body.append(root);
  document.body.style.overflow = 'hidden';

  const close = () => {
    root.remove(); document.body.style.overflow = '';
    cleanupFns.forEach((f) => f()); cleanupFns = [];
    saveHubLayout(layout);
  };
  const unTel = (() => {
    const h = (e: Event) => { const s = (e as CustomEvent<TelSnapshot>).detail; if (root.isConnected) { sampleGraphs(s); if (!grid.querySelector('.w.dragging')) paintPreview(); } };
    window.addEventListener('aterre-telemetry', h);
    return () => window.removeEventListener('aterre-telemetry', h);
  })();
  cleanupFns.push(unTel);
  void Tel.catalog().then((f) => { FIELDS_CACHE = f; paintPreview(); paintProps(); });
  void Tel.actions().then((a) => { ACTIONS_CACHE = a; paintProps(); });

  /* barre */
  const bar = h('div', { class: 'bar' },
    h('h2', {}, '✈ Éditeur du tableau de bord mobile'),
    h('span', { class: 'sp' }),
    h('button', { class: 'btn2', type: 'button', onclick: () => { layout = norm(loadHubLayout()); paintAll(); } }, '↺ Recharger'),
    h('button', { class: 'btn2', type: 'button', onclick: () => { saveHubLayout(layout); bar.append(h('span', { style: 'color:#33d17a;font-size:12px;margin-left:6px' }, '✓ poussé au hub')); window.setTimeout(() => { (bar.lastChild as HTMLElement)?.remove(); }, 1500); } }, '💾 Enregistrer & pousser'),
    h('button', { class: 'btn2', type: 'button', onclick: () => { saveHubLayout(layout); close(); } }, '✕ Fermer'),
  );

  /* colonne pages */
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
          const w: Widget = p.t === 'button' ? { t: 'button', action: 'v_lights', label: 'Lumières' } : { t: p.t, field: defaultFieldFor(p.t), size: 1 };
          if (p.t === 'ship' || p.t === 'graph') w.size = 2;
          layout.pages[curPage].widgets.push(w);
          selected = layout.pages[curPage].widgets.length - 1;
          paintAll();
        } }, p.label));
      }
      return pal;
    })(),
  );

  /* zone centrale : preview */
  const grid = h('div', { class: 'grid' });
  const main = h('div', { class: 'main' },
    h('p', { class: 'preview-hint' }, 'Aperçu en direct (télémétrie réelle). Glisse un widget pour le déplacer (échange en direct) · clic = sélection · taille 1-3 colonnes.'),
    grid);

  /* colonne propriétés */
  const props = h('div', { class: 'right' });
  props.append(h('p', { class: 'preview-hint' }, 'Propriétés du widget'));
  root.append(bar, h('div', { class: 'body' }, left, main, props));

  function defaultFieldFor(t: string): string {
    if (t === 'pip') return 'pwr_weapons';
    if (t === 'lamp') return 'ann_shld';
    return 'hull';
  }

  function paintAll() { paintPages(); paintPreview(); paintProps(); saveHubLayout(layout); }
  function paintPages() {
    clear(pagesList);
    layout.pages.forEach((p, i) => {
      pagesList.append(h('button', { class: i === curPage ? 'on' : '', type: 'button', onclick: () => { curPage = i; selected = null; paintAll(); } }, p.name + ' (' + p.widgets.length + ')'));
    });
  }

  function paintPreview() {
    clear(grid);
    const snap = lastTelemetry();
    const page = layout.pages[curPage];
    if (!page) return;
    page.widgets.forEach((w, i) => {
      const d = h('div', { class: 'w' + (i === selected ? ' sel' : '') });
      renderWidgetPreview(d, w, snap);
      d.dataset.idx = String(i);
      // Widget interactif : badge ⚡ + déclenchement de l'action via le SDK (test depuis l'éditeur).
      if (w.action && w.t !== 'button') {
        d.classList.add('act');
        d.append(h('span', { class: 'act-badge', title: 'Action au clic : ' + w.action }, '⚡'));
        d.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('button')) return; // les outils passent avant
          if (w.action) void Tel.trigger(w.action).then((s) => bar.dataset.last = s).catch(() => undefined);
        });
      }
      const tools = h('div', { class: 'wtools' });
      tools.append(
        h('button', { type: 'button', title: 'Taille 1-3 colonnes', onclick: () => { w.size = ((w.size || 1) % 3) + 1; paintAll(); } }, '⇔'),
        h('button', { type: 'button', title: 'Propriétés', onclick: () => { selected = i; paintAll(); } }, '⚙'),
        h('button', { type: 'button', title: 'Supprimer', onclick: () => { page.widgets.splice(i, 1); selected = null; paintAll(); } }, '✕'),
      );
      d.append(tools);
      // Drag & drop au pointer : HTML5 DnD est intercepté/désactivé par Tauri dans
      // la webview (dragDropEnabled), donc drag maison. Mouvement > 6 px = déplacement
      // avec échange en direct sur le widget survolé, clic sans mouvement = sélection.
      d.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
        const startX = e.clientX, startY = e.clientY;
        let dragging = false;
        let dropIdx = i; // position d'insertion calculée au fil du survol
        const move = (ev: PointerEvent) => {
          if (!dragging) {
            if (Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 6) return;
            dragging = true;
            d.classList.add('dragging');
          }
          // Drag calme : le widget reste à sa place, on calcule seulement où il atterrirait.
          const sibs = [...grid.children] as HTMLElement[];
          let target: HTMLElement | null = null;
          for (const sib of sibs) {
            if (sib === d) continue;
            const r = sib.getBoundingClientRect();
            if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top - 8 && ev.clientY <= r.bottom + 8) target = sib;
          }
          dropIdx = target ? Number(target.dataset.idx) : i;
          if (target && ev.clientY > target.getBoundingClientRect().top + target.getBoundingClientRect().height / 2) dropIdx += 1;
          for (const sib of sibs) sib.classList.toggle('droptarget', sib === target);
        };
        const up = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          for (const sib of grid.children) (sib as HTMLElement).classList.remove('droptarget');
          if (dragging) {
            // Un seul changement d'ordre, au relâchement : zéro saut pendant le drag.
            const ws = layout.pages[curPage].widgets;
            const [moved] = ws.splice(i, 1);
            const dest = dropIdx > i ? dropIdx - 1 : dropIdx;
            ws.splice(dest, 0, moved);
            selected = dest;
            paintAll();
          } else {
            selected = i;
            paintPreview(); paintProps();
          }
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });
      grid.append(d);
    });
    if (!page.widgets.length) grid.append(h('p', { class: 'preview-hint', style: 'grid-column:span 3' }, 'Page vide : ajoute des widgets depuis la palette à gauche.'));
  }

  function paintProps() {
    clear(props);
    const w = selected != null ? layout.pages[curPage].widgets[selected] : null;
    if (!w) { props.append(h('p', { class: 'preview-hint' }, 'Sélectionne un widget pour éditer ses propriétés.')); return; }
    props.append(h('p', { class: 'preview-hint' }, 'Widget « ' + w.t + ' »'));
    if (w.t === 'button') {
      const sel = h('select');
      const cats = new Map<string, { name: string }[]>();
      for (const a of ACTIONS_CACHE) { if (!cats.has(a.category)) cats.set(a.category, []); cats.get(a.category)!.push(a); }
      for (const [cat, list] of [...cats.entries()].sort()) {
        const og = h('optgroup', { label: cat });
        for (const a of list) og.append(h('option', { value: a.name, selected: a.name === w.action }, a.name));
        sel.append(og);
      }
      sel.addEventListener('change', () => { w.action = sel.value; paintPreview(); saveHubLayout(layout); });
      props.append(h('div', { class: 'prop' }, h('label', {}, 'Action du jeu'), sel));
    } else if (w.t !== 'ship') {
      const sel = h('select');
      const groups: [string, string[]][] = [
        ['Jauges / barres / graphes (ratio ou nombre)', ['ratio', 'gauge', 'scalar', 'count']],
        ['Valeurs / lampes (état, texte)', ['bool', 'enum', 'scalar', 'count']],
      ];
      const seen = new Set<string>();
      for (const [title, kinds] of groups) {
        const og = h('optgroup', { label: title });
        for (const f of FIELDS_CACHE) {
          if (!kinds.includes(f.kind) || seen.has(f.id + title)) continue;
          if (title.includes('Jauges') && !['ratio', 'gauge', 'scalar', 'count'].includes(f.kind)) continue;
          if (title.includes('Valeurs') && !['bool', 'enum', 'scalar', 'count'].includes(f.kind)) continue;
          seen.add(f.id + title);
          og.append(h('option', { value: f.id, selected: f.id === w.field }, (f.long_label || f.label) + ' · ' + f.kind + (f.unit ? ' (' + f.unit + ')' : '')));
        }
        sel.append(og);
      }
      sel.addEventListener('change', () => { w.field = sel.value; paintPreview(); saveHubLayout(layout); });
      props.append(h('div', { class: 'prop' }, h('label', {}, 'Champ de télémétrie'), sel));
    }
    const lab = h('input', { type: 'text', placeholder: 'Libellé personnalisé (optionnel)', value: w.label || '' });
    lab.addEventListener('change', () => { w.label = lab.value || undefined; paintPreview(); saveHubLayout(layout); });
    props.append(h('div', { class: 'prop' }, h('label', {}, 'Libellé'), lab));
    const sizeSel = h('select');
    for (const s of [1, 2, 3]) sizeSel.append(h('option', { value: String(s), selected: (w.size || 1) === s }, s === 1 ? 'Petit (1 colonne)' : s === 2 ? 'Moyen (2 colonnes)' : 'Large (3 colonnes)'));
    sizeSel.addEventListener('change', () => { w.size = Number(sizeSel.value); paintPreview(); saveHubLayout(layout); });
    props.append(h('div', { class: 'prop' }, h('label', {}, 'Taille'), sizeSel));
    if (w.t !== 'button') {
      // Action optionnelle au clic : tout widget (jauge, valeur, lampe…) peut aussi déclencher.
      const asel = h('select');
      asel.append(h('option', { value: '', selected: !w.action }, '— aucune (widget indicatif) —'));
      const cats = new Map<string, { name: string }[]>();
      for (const a of ACTIONS_CACHE) { if (!cats.has(a.category)) cats.set(a.category, []); cats.get(a.category)!.push(a); }
      for (const [cat, list] of [...cats.entries()].sort()) {
        const og = h('optgroup', { label: cat });
        for (const a of list) og.append(h('option', { value: a.name, selected: a.name === w.action }, a.name));
        asel.append(og);
      }
      asel.addEventListener('change', () => { w.action = asel.value || undefined; paintPreview(); saveHubLayout(layout); });
      props.append(h('div', { class: 'prop' }, h('label', {}, '⚡ Action au clic (optionnel)'), asel));
    }
  }

  paintAll();
}
