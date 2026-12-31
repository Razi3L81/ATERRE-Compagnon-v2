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

interface Widget { t: string; field?: string; action?: string; label?: string; size?: number }
interface DeckPage { name: string; widgets: Widget[] }
interface DeckLayout { pages: DeckPage[] }

const WIDGET_TYPES: { t: string; label: string }[] = [
  { t: 'gauge', label: '🎯 Jauge' }, { t: 'bar', label: '▬ Barre' }, { t: 'value', label: '123 Valeur' },
  { t: 'pip', label: '⠿ Pips' }, { t: 'lamp', label: '💡 Lampe' }, { t: 'graph', label: '📈 Graphe' },
  { t: 'ship', label: '🚀 Vaisseau' }, { t: 'button', label: '🔘 Bouton' },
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
#deck .w { background: #12161e; border: 1px solid #232a36; border-radius: 12px; padding: 10px 12px; position: relative; min-height: 70px; user-select: none; }
#deck .w.sel { border-color: #d1232a; }
#deck .w .lbl { color: #7d8a9b; font-size: 11px; text-transform: uppercase; letter-spacing: .08em; }
#deck .w .val { font-size: 20px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
#deck .w .hbar { height: 5px; border-radius: 3px; background: #232a36; margin-top: 7px; overflow: hidden; }
#deck .w .hbar i { display: block; height: 100%; width: 0; background: #33d17a; border-radius: 3px; }
#deck .wtools { position: absolute; top: -12px; right: 6px; display: none; gap: 4px; z-index: 3; }
#deck .w:hover .wtools, #deck .w.sel .wtools { display: flex; }
#deck .w .wtools button { background: #181d27; border: 1px solid #232a36; color: #d9e0e8; border-radius: 6px; padding: 2px 8px; font-size: 12px; cursor: pointer; }
#deck .w .wtools .grip { cursor: grab; color: #35b9c6; font-weight: 700; }
#deck .w.dragging { opacity: .35; }
#deck .ph { border: 2px dashed #35b9c6; border-radius: 12px; min-height: 70px; background: rgba(53,185,198,.07); }
#deck .ghost { position: fixed; z-index: 99; pointer-events: none; background: #12161e; border: 1px solid #d1232a;
  border-radius: 12px; opacity: .9; box-shadow: 0 10px 28px rgba(0,0,0,.55); display: flex; align-items: center;
  justify-content: center; color: #7d8a9b; font-size: 13px; font-weight: 600; }
#deck .w.act { cursor: pointer; }
#deck .act-badge { position: absolute; top: -10px; left: 10px; background: #181d27; border: 1px solid #232a36;
  color: #35b9c6; border-radius: 8px; padding: 1px 6px; font-size: 11px; z-index: 3; }
#deck .w.flash-ok { border-color: #33d17a !important; box-shadow: 0 0 10px rgba(51,209,122,.35); }
#deck .w.flash-err { border-color: #e0343a !important; box-shadow: 0 0 10px rgba(224,52,58,.35); }
#deck .preview-hint { color: #7d8a9b; font-size: 12px; margin: 0 0 10px; }
#deck canvas { width: 100%; display: block; }
#deck .prop { margin-bottom: 10px; }
#deck .prop label { display: block; color: #7d8a9b; font-size: 11px; text-transform: uppercase; margin-bottom: 4px; }
#deck .prop select, #deck .prop input { width: 100%; background: #0b0e13; color: #d9e0e8; border: 1px solid #232a36; border-radius: 8px; padding: 8px; font-size: 13px; }
body.deck-noselect { user-select: none; }
`;
  document.head.append(st);
}

/* --------------------------- construction d'un widget (DOM stable + update) ---------------------------
   Chaque widget est construit UNE fois ; update(snap) ne modifie que ses valeurs internes.
   La grille n'est jamais reconstruite par la télémétrie. */
function buildWidget(w: Widget): { el: HTMLElement; update: (snap: TelSnapshot | null) => void } {
  const d = h('div', { class: 'w' });
  d.style.gridColumn = 'span ' + (w.size || 1);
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
    case 'button': {
      d.style.padding = '0'; d.style.border = '0'; d.style.background = 'none';
      d.append(h('button', { class: 'btn2', style: 'width:100%;min-height:52px' }, w.label || w.action || '?'));
      break;
    }
  }
  return { el: d, update };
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

  let built: { el: HTMLElement; update: (snap: TelSnapshot | null) => void }[] = [];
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
  const bar = h('div', { class: 'bar' },
    h('h2', {}, '✈ Éditeur du tableau de bord mobile'),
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

  /* zone centrale : la grille (DOM stable) */
  const grid = h('div', { class: 'grid' });
  const main = h('div', { class: 'main' },
    h('p', { class: 'preview-hint' }, 'Aperçu en direct. Déplace un widget par sa poignée ',
      h('b', { style: 'color:#35b9c6' }, '⠿'), ' (en haut du widget) · clic = sélection · taille via ⇔ ou à droite.'),
    grid);

  /* colonne propriétés */
  const props = h('div', { class: 'right' });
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

  /* ------------------ déplacement : poignée ⠿ → fantôme + emplacement ------------------ */
  function startDrag(e: PointerEvent, d: HTMLElement, fromIdx: number) {
    e.preventDefault();
    const grip = e.currentTarget as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const rect = d.getBoundingClientRect();
    const ghost = h('div', { class: 'ghost' }, '⠿ ' + (d.querySelector('.lbl')?.textContent || 'widget'));
    ghost.style.width = rect.width + 'px'; ghost.style.height = rect.height + 'px';
    root.append(ghost);
    document.body.classList.add('deck-noselect');
    d.classList.add('dragging');
    const ph = h('div', { class: 'ph' });
    ph.style.gridColumn = d.style.gridColumn;
    grid.insertBefore(ph, d);

    const moveGhost = (x: number, y: number) => {
      ghost.style.left = (x - rect.width / 2) + 'px';
      ghost.style.top = (y - 16) + 'px';
    };
    moveGhost(e.clientX, e.clientY);

    const move = (ev: PointerEvent) => {
      moveGhost(ev.clientX, ev.clientY);
      // Cherche le widget survolé (hors fantôme, hors emplacement, hors widget déplacé).
      let target: HTMLElement | null = null;
      for (const sib of [...grid.children] as HTMLElement[]) {
        if (sib === ph || sib === d) continue;
        const r = sib.getBoundingClientRect();
        if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top - 10 && ev.clientY <= r.bottom + 10) target = sib;
      }
      if (target) {
        const r = target.getBoundingClientRect();
        grid.insertBefore(ph, ev.clientY < r.top + r.height / 2 ? target : target.nextSibling);
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      ghost.remove();
      document.body.classList.remove('deck-noselect');
      d.classList.remove('dragging');
      // Position finale = nb de widgets avant l'emplacement (widget déplacé exclu).
      let dest = 0;
      for (const sib of [...grid.children]) {
        if (sib === d) continue;
        if (sib === ph) break;
        dest++;
      }
      ph.remove();
      const ws = layout.pages[curPage].widgets;
      if (dest !== fromIdx) {
        const [moved] = ws.splice(fromIdx, 1);
        ws.splice(dest, 0, moved);
        selected = dest;
        dragJustNow = true;
        window.setTimeout(() => { dragJustNow = false; }, 350);
        paintAll();
      } else {
        // Pas de changement : repeint simplement (supprime l'emplacement).
        paintPreview();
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
      if (i === selected) d.classList.add('sel');
      d.dataset.idx = String(i);
      // Widget interactif : badge ⚡ + déclenchement de l'action via le SDK (test depuis l'éditeur).
      if (w.action && w.t !== 'button') {
        d.classList.add('act');
        d.append(h('span', { class: 'act-badge', title: 'Action au clic : ' + w.action }, '⚡'));
        d.addEventListener('click', () => {
          if (dragJustNow) return;
          if (w.action) void Tel.trigger(w.action)
            .then(() => { d.classList.add('flash-ok'); window.setTimeout(() => d.classList.remove('flash-ok'), 900); })
            .catch(() => { d.classList.add('flash-err'); window.setTimeout(() => d.classList.remove('flash-err'), 1500); });
        });
      }
      const tools = h('div', { class: 'wtools' });
      const grip = h('button', { class: 'grip', type: 'button', title: 'Glisser pour déplacer (maintiens le bouton)' }, '⠿');
      grip.addEventListener('pointerdown', (e) => startDrag(e, d, i));
      tools.append(grip,
        h('button', { type: 'button', title: 'Taille 1-3 colonnes', onclick: () => { w.size = ((w.size || 1) % 3) + 1; paintAll(); } }, '⇔'),
        h('button', { type: 'button', title: 'Propriétés', onclick: () => { selected = i; paintAll(); } }, '⚙'),
        h('button', { type: 'button', title: 'Supprimer', onclick: () => { page.widgets.splice(i, 1); selected = null; paintAll(); } }, '✕'),
      );
      d.append(tools);
      // Clic simple = sélection (les boutons d'outils passent avant).
      d.addEventListener('click', (e) => {
        if (dragJustNow || (e.target as HTMLElement).closest('button')) return;
        selected = i; paintPreview(); paintProps();
      });
      grid.append(d);
      built.push(bw);
    });
    for (const b of built) b.update(snap);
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
