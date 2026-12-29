import { Api, TradeMeta, TradeRoute } from '../api';
import { clear, fmtInt, h, lsGet, lsSet, norm, openModal, toast } from '../util';
import { lastTelemetry } from '../telemetry';
import { buildPlan, exportRouteCode, loadRoute, loadRuns, parseRouteCode, planFromShared, runsStats, saveRoute, saveRuns } from '../route';

interface Form {
  ship: string; scu: number; fill: boolean; budget: number; commodity: string; system: string; mode: string;
  sort: string; order: string; maxAge: string; stock: boolean; legal: boolean;
}
const FORM_KEY = 'aterre_trade_form';

/** Rapprochement souple entre le nom du jeu (télémétrie) et celui de la liste UEX : « Grey's Shiv » ↔ « Grey's Market Shiv ». */
const toks = (s: string) => norm(s).split(' ').filter((t) => t && t !== 's' && t !== 'the');
function findVehicle<V extends { name: string }>(gameName: string, maker: string, list: V[]): V | undefined {
  const attempts = [toks(gameName), toks(`${maker} ${gameName}`)];
  for (const g of attempts) {
    if (!g.length) continue;
    const gs = new Set(g);
    let best: V | undefined; let bestScore = 0;
    for (const v of list) {
      const t = toks(v.name); const ts = new Set(t);
      const inter = [...gs].filter((x) => ts.has(x)).length;
      const subset = inter === gs.size || inter === ts.size; // un nom contient l'autre
      const score = inter / (gs.size + ts.size - inter);
      if ((subset && score > bestScore) || (!best && score >= 0.6 && score > bestScore)) { best = v; bestScore = score; }
    }
    if (best) return best;
  }
  return undefined;
}
const DEFAULTS: Form = { ship: '', scu: 32, fill: true, budget: 100000, commodity: '', system: '', mode: 'single', sort: 'profit', order: 'desc', maxAge: '24', stock: false, legal: true };
let routes: TradeRoute[] = [];

const sortKey = (r: TradeRoute, k: string): number => {
  switch (k) {
    case 'roi': return r.roi;
    case 'margin': return r.margin_scu;
    case 'cost': return r.cost;
    case 'qty': return r.qty;
    case 'age': return -(r.age_h || 0);
    default: return r.profit;
  }
};

function routeText(r: TradeRoute): string {
  return r.legs.map((l) => `${l.from} -> ${l.to} : ${l.commodity} (achat ${Math.round(l.buy)} / vente ${Math.round(l.sell)}, ${l.qty} SCU)`).join('\n')
    + `\nProfit estimé : ${Math.round(r.profit)} UEC (ROI ${r.roi} %)\n[Données UEX — vérifier en jeu]`;
}

function card(r: TradeRoute): HTMLElement {
  const badges = h('div', { class: 'chips' });
  if (r.stale) badges.append(h('span', { class: 'chip warn' }, `Prix anciens (${r.age_h || '?'} h)`));
  else if (r.age_h) badges.append(h('span', { class: 'chip ok' }, `${r.age_h} h`));
  if (!r.legal) badges.append(h('span', { class: 'chip danger' }, 'Illégal'));
  if (r.stock > 0) badges.append(h('span', { class: 'chip' }, `Stock ~${Math.round(r.stock)} SCU`));
  const kpi = (v: string, l: string, cls = '') => h('div', { class: 'kpi' }, h('b', { class: cls }, v), h('span', {}, l));
  const copy = h('button', { class: 'btn small', type: 'button' }, '📋 Copier l’itinéraire');
  copy.addEventListener('click', () => { void navigator.clipboard?.writeText(routeText(r)); copy.textContent = '✔ Copié !'; window.setTimeout(() => { copy.textContent = '📋 Copier l’itinéraire'; }, 1500); });
  const follow = h('button', { class: 'btn primary small', type: 'button', title: 'Affiche cette route dans le HUD et avance quand tu arrives au point' }, '🧭 Suivre cette route');
  follow.addEventListener('click', () => { saveRoute(buildPlan(r)); toast('Route suivie : elle s’affiche dans le HUD et avance quand tu arrives à chaque point.', 6000); follow.textContent = '✔ Route suivie'; });
  const share = h('button', { class: 'btn small', type: 'button', title: 'Copie un code à coller dans Discord : un autre membre pourra importer la route' }, '⇩ Code de partage');
  share.addEventListener('click', () => {
    void navigator.clipboard?.writeText(exportRouteCode(buildPlan(r)));
    share.textContent = '✔ Code copié !'; window.setTimeout(() => { share.textContent = '⇩ Code de partage'; }, 1500);
    toast('Code de route copié : colle-le dans Discord — les membres l’importent en un clic.');
  });
  return h('article', { class: 'trade-card' },
    h('div', { class: 'wk-top' },
      h('div', {}, h('h3', {}, r.commodity, ' ', h('span', { class: `chip ${r.hops > 1 ? 'warn' : 'ok'}` }, r.hops > 1 ? `${r.hops} bornes` : 'A → B')),
        h('div', { class: 'muted small' }, [r.system, r.buy_loc].filter(Boolean).join(' · '))), badges),
    h('div', { class: 'kpis' }, kpi(`+${fmtInt(Math.round(r.profit))}`, 'Profit net', 'ok-text'), kpi(`${r.roi} %`, 'ROI'), kpi(fmtInt(Math.round(r.margin_scu)), 'Marge / SCU'), kpi(String(r.qty), 'SCU transportés'), kpi(fmtInt(Math.round(r.cost)), 'Investissement')),
    h('ul', { class: 'legs' }, ...r.legs.map((l) => h('li', {}, h('span', { class: 'route' }, `${l.from} → ${l.to}`), h('span', { class: 'muted' }, `${l.commodity} · acheter ${fmtInt(Math.round(l.buy))} / vendre ${fmtInt(Math.round(l.sell))} · ${l.qty} SCU`)))),
    h('div', { class: 'toolbar' }, follow, copy, share),
  );
}

export async function renderTrade(container: HTMLElement) {
  clear(container);
  const f: Form = { ...DEFAULTS, ...lsGet<Partial<Form>>(FORM_KEY, {}) };
  const status = h('p', { class: 'info-bar' }, 'Chargement des listes (vaisseaux, ressources)…');
  const out = h('div', { class: 'trade-results' });
  const routeBox = h('section', { class: 'panel', hidden: true });
  const drawRoute = () => {
    const plan = loadRoute();
    routeBox.hidden = !plan;
    clear(routeBox);
    if (!plan) return;
    const stop = plan.stops[plan.idx];
    routeBox.append(h('h4', {}, `Route suivie · ${plan.commodity}`),
      h('p', { class: 'small' }, plan.done ? '✔ Route terminée.' : plan.arrived ? `✔ Arrivé : ${stop?.name}` : `▶ Prochaine étape : ${stop?.name}`),
      h('div', { class: 'toolbar' },
        h('button', { class: 'btn small danger', type: 'button', onclick: () => { saveRoute(null); drawRoute(); } }, 'Arrêter le suivi'),
        h('button', { class: 'btn small', type: 'button', onclick: () => {
          void navigator.clipboard?.writeText(exportRouteCode(plan));
          toast('Code de la route suivie copié : colle-le dans Discord.');
        } }, '⇩ Partager')));
  };
  drawRoute();
  const importBtn = h('button', { class: 'btn', type: 'button', title: 'Colle un code « ATERRE-ROUTE:… » reçu d’un membre' }, '⇧ Importer une route partagée');
  importBtn.addEventListener('click', () => {
    const ta = h('textarea', { style: 'width:100%; min-height:110px; font:12px Consolas,monospace', placeholder: 'ATERRE-ROUTE:…' }) as HTMLTextAreaElement;
    const msg = h('p', { class: 'muted small' });
    const form = h('div', { class: 'form-stack' },
      h('p', { class: 'muted' }, 'Colle le code de partage reçu (Discord, copié depuis Trade Route). La route s’installe dans le HUD avec sa progression à zéro — les prix affichés sont ceux du calcul d’origine.'),
      ta, msg,
      h('button', { class: 'btn primary', type: 'button', onclick: () => {
        try {
          const shared = parseRouteCode(ta.value);
          if (!window.confirm(`Importer la route « ${shared.commodity} » (+${Math.round(shared.profit)} aUEC, ${shared.stops.length} étapes) ? Elle remplace la route suivie.`)) return;
          saveRoute(planFromShared(shared));
          modal.close();
          drawRoute();
          toast('Route importée : elle s’affiche dans le HUD.', 6000);
        } catch (e) { msg.textContent = `✖ ${e instanceof Error ? e.message : String(e)}`; }
      } }, 'Importer'));
    const modal = openModal('Importer une route ATERRE', form);
  });
  const routeTimer = window.setInterval(() => { if (!document.body.contains(routeBox)) { window.clearInterval(routeTimer); return; } drawRoute(); }, 2000);

  /* ----- MY RUNS : profits réels des routes suivies ----- */
  const runsBox = h('section', { class: 'panel' });
  const runsHead = h('h4', {}, 'My Runs — tes profits réels');
  const runsList = h('div');
  const drawRuns = () => {
    const st = runsStats();
    const runs = loadRuns().slice(0, 15);
    clear(runsList);
    runsList.append(h('div', { class: 'stat-row' },
      h('div', { class: 'stat' }, h('b', {}, `${fmtInt(st.today)} aUEC`), h('span', { class: 'muted small' }, ` aujourd'hui (${st.todayCount} run${st.todayCount > 1 ? 's' : ''})`)),
      h('div', { class: 'stat' }, h('b', {}, `${fmtInt(st.week)} aUEC`), h('span', { class: 'muted small' }, ' cette semaine')),
      h('div', { class: 'stat' }, h('b', {}, `${fmtInt(st.profit)} aUEC`), h('span', { class: 'muted small' }, ` depuis toujours (${st.count} runs)`)),
    ));
    if (runs.length) {
      runsList.append(h('table', { class: 'shp-table' },
        h('thead', {}, h('tr', {}, h('th', {}, 'Date'), h('th', {}, 'Marchandise'), h('th', {}, 'Trajet'), h('th', {}, 'Profit'), h('th', {}, 'ROI'), h('th', {}, 'Durée'))),
        h('tbody', {}, ...runs.map((r) => h('tr', {},
          h('td', {}, new Date(r.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })),
          h('td', {}, r.commodity),
          h('td', {}, `${r.from} → ${r.to}`),
          h('td', {}, `${fmtInt(r.profit)} aUEC`),
          h('td', {}, `${r.roi ? `${Math.round(r.roi)} %` : '—'}`),
          h('td', {}, r.ms > 60_000 ? `${Math.round(r.ms / 60_000)} min` : `${Math.round(r.ms / 1000)} s`),
        )))));
      runsList.append(h('button', { class: 'btn small', type: 'button', onclick: () => { if (window.confirm('Effacer tout l’historique des runs ?')) { saveRuns([]); drawRuns(); } } }, 'Effacer l’historique'));
    } else {
      runsList.append(h('p', { class: 'muted small' }, 'Aucun run pour l’instant. Suis une route (🧭 Suivre cette route) : quand elle est terminée, ton profit s’ajoute ici automatiquement.'));
    }
  };
  drawRuns();
  runsBox.append(runsHead, runsList);
  const runsTimer = window.setInterval(() => { if (!document.body.contains(runsBox)) { window.clearInterval(runsTimer); return; } drawRuns(); }, 5000);

  const meta = h('p', { class: 'muted small' });

  const sel = (opts: [string, string][], value: string) => {
    const s = h('select', {});
    for (const [v, l] of opts) s.append(h('option', { value: v, selected: v === value }, l));
    return s;
  };
  const ship = sel([['', '— Manuel (SCU) —']], f.ship);
  const scu = h('input', { type: 'number', min: '1', value: String(f.scu) });
  const fill = h('input', { type: 'checkbox', checked: f.fill });
  const budget = h('input', { type: 'number', min: '0', step: '1000', value: String(f.budget) });
  const commodity = sel([['', 'Toutes']], f.commodity);
  const system = sel([['', 'Tous']], f.system);
  const mode = sel([['single', 'Mono-hop (A → B)'], ['multi', 'Circuit multi-hop']], f.mode);
  const sort = sel([['profit', 'Profit total'], ['roi', 'ROI (%)'], ['margin', 'Marge / SCU'], ['cost', 'Investissement'], ['qty', 'SCU transportés'], ['age', 'Fraîcheur (âge)']], f.sort);
  const order = sel([['desc', '↓ Décroissant'], ['asc', '↑ Croissant']], f.order);
  const maxAge = sel([['', 'Tous'], ['6', '≤ 6 h'], ['12', '≤ 12 h'], ['24', '≤ 24 h'], ['48', '≤ 48 h']], f.maxAge);
  const stock = h('input', { type: 'checkbox', checked: f.stock });
  const legal = h('input', { type: 'checkbox', checked: f.legal });
  const go = h('button', { class: 'btn primary', type: 'button' }, 'Calculer 🚀');
  let vehicles: TradeMeta['vehicles'] = [];

  const applyShip = () => {
    const v = vehicles.find((x) => String(x.id) === ship.value);
    if (!ship.value || !v) { scu.readOnly = false; return; }
    if (fill.checked) { scu.value = String(v.scu); scu.readOnly = true; }
    else { scu.readOnly = false; scu.max = String(v.scu); if (Number(scu.value) > v.scu) scu.value = String(v.scu); }
  };
  ship.addEventListener('change', applyShip);
  fill.addEventListener('change', applyShip);

  const telBtn = h('button', { class: 'btn small', type: 'button', title: 'Utilise le vaisseau détecté par la télémétrie du jeu (lecture locale)' }, '🛰 Mon vaisseau actuel');
  telBtn.addEventListener('click', () => {
    const t = lastTelemetry();
    const name = t?.fields.veh_name;
    if (!name || t?.status !== 'connected') { toast('Aucun vaisseau détecté : connecte la télémétrie (module Télémétrie) et monte dans ton vaisseau.', 6000); return; }
    const v = findVehicle(name, t?.fields.veh_manufacturer ?? '', vehicles);
    if (!v) { toast(`« ${name} » est introuvable dans la liste Trade Route : choisis-le à la main.`, 6000); return; }
    ship.value = String(v.id); applyShip();
    const sys = t?.fields.location_system?.toLowerCase();
    const opt = sys ? [...system.options].find((o) => o.value.toLowerCase() === sys) : undefined;
    if (opt) system.value = opt.value;
    toast(`Vaisseau : ${v.name} (${v.scu} SCU)${opt ? ` · système ${opt.value}` : ''}`);
  });
  const field = (label: string, ...inner: Node[]) => h('label', { class: 'field' }, h('span', {}, label), ...inner);
  container.append(h('div', { class: 'view' },
    h('header', { class: 'view-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Commerce · données UEX'), h('h1', {}, 'Trade Route'), h('p', { class: 'muted' }, 'Calcule les routes de trading les plus rentables selon ton vaisseau et ton budget.'))),
    h('div', { class: 'trade-form' },
      field('Vaisseau', ship, telBtn), field('Capacité (SCU)', scu, h('label', { class: 'check' }, fill, ' Remplir entièrement')), field('Budget (UEC)', budget),
      field('Ressource', commodity), field('Système', system), field('Type de route', mode), field('Trier par', sort), field('Ordre', order), field('Prix max. âge', maxAge),
      h('div', { class: 'field' }, h('label', { class: 'check' }, stock, ' Stock reporté requis'), h('label', { class: 'check' }, legal, ' Légaux uniquement')),
      h('div', { class: 'field' }, go),
      h('div', { class: 'toolbar' }, importBtn)),
    routeBox, runsBox, meta, status, out,
    h('p', { class: 'muted small' }, 'Données communautaires via UEX Corp : prix indicatifs, vérifie toujours en jeu avant d’acheter.'),
  ));

  const save = () => lsSet(FORM_KEY, { ship: ship.value, scu: Number(scu.value) || 1, fill: fill.checked, budget: Number(budget.value) || 0, commodity: commodity.value, system: system.value, mode: mode.value, sort: sort.value, order: order.value, maxAge: maxAge.value, stock: stock.checked, legal: legal.checked });

  const draw = () => {
    clear(out);
    const arr = routes.slice().sort((a, b) => {
      const va = sortKey(a, sort.value), vb = sortKey(b, sort.value);
      if (va === vb) return b.profit - a.profit;
      return order.value === 'asc' ? va - vb : vb - va;
    });
    if (!arr.length) { out.append(h('p', { class: 'muted' }, 'Aucune route trouvée avec ces paramètres. Essaie une autre ressource, un autre système, ou augmente le budget / l’âge max des prix.')); return; }
    const grid = h('div', { class: 'trade-grid' });
    for (const r of arr) grid.append(card(r));
    out.append(grid);
  };
  sort.addEventListener('change', () => { save(); if (routes.length) draw(); });
  order.addEventListener('change', () => { save(); if (routes.length) draw(); });

  go.addEventListener('click', async () => {
    go.disabled = true; go.textContent = 'Calcul…'; status.className = 'info-bar'; status.textContent = 'Récupération des prix UEX et calcul des routes…';
    if (ship.value && fill.checked) applyShip();
    save();
    try {
      const r = await Api.tradeSearch({
        scu: Number(scu.value) || 1, budget: Number(budget.value) || 0, system: system.value, mode: mode.value,
        commodity_id: commodity.value ? Number(commodity.value) : undefined, max_age_h: maxAge.value || undefined,
        require_stock: stock.checked ? 1 : undefined, legal_only: legal.checked ? 1 : undefined,
      });
      routes = r.routes ?? [];
      status.textContent = `${r.count} route${r.count > 1 ? 's' : ''} · prix UEX de ${r.fetched_at}`;
      draw();
    } catch (e) {
      status.className = 'info-bar error';
      status.textContent = `⚠ ${e instanceof Error ? e.message : String(e)}`;
    } finally { go.disabled = false; go.textContent = 'Calculer 🚀'; }
  });

  try {
    const r = await Api.tradeMeta();
    const d = r.data;
    vehicles = d.vehicles ?? [];
    for (const s of d.systems ?? []) system.append(h('option', { value: s, selected: s === f.system }, s));
    for (const c of d.commodities ?? []) commodity.append(h('option', { value: String(c.id), selected: String(c.id) === f.commodity }, c.name + (c.legal === false ? ' (illégal)' : '')));
    for (const v of vehicles) ship.append(h('option', { value: String(v.id) }, `${v.name} · ${v.scu} SCU`));
    if (f.ship && [...ship.options].some((x) => x.value === f.ship)) ship.value = f.ship;
    applyShip();
    if (d.fetched_at) meta.textContent = `Données UEX mises à jour à ${d.fetched_at}${r.stale ? ' (copie hors-ligne)' : ''}`;
    status.textContent = '';
  } catch (e) {
    status.className = 'info-bar error';
    status.textContent = `⚠ ${e instanceof Error ? e.message : String(e)}`;
    toast('Trade Route indisponible : le plugin ou le token UEX est-il actif sur le site ?', 6000);
  }
}
