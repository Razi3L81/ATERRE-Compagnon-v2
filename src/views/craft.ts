/* Craft — vue native du plugin ATERRE - CRAFT (sc-craft.tools), même ergonomie que le site :
   grille de cartes BP → fiche en fenêtre popup (qualité de fabrication, effets, minage)
   + file Fabricator avec quantités et ressources agrégées. */

import { h, clear, lsGet, lsSet, openModal, navigate } from '../util';
import { getJson } from '../api';
import {
  CatalogData,
  CatalogItem,
  MiningData,
  recipeDetail,
  fmtScu,
  catParts,
  normalizeName,
} from '../craft/shared';

const OWNED_KEY = 'aterre_craft_owned';
const QUEUE_KEY = 'aterre_craft_queue';
/** BP à ouvrir au prochain rendu (envoyé par le Journal de bord). */
export const FOCUS_KEY = 'aterre_craft_focus';

/** Ouvre le module Craft sur la fiche d'un blueprint reçu en jeu. */
export function openCraftFor(name: string) {
  lsSet(FOCUS_KEY, name);
  navigate('craft');
}

function loadOwned(): Set<string> {
  try {
    return new Set((lsGet<string[]>(OWNED_KEY, [])).filter(Boolean));
  } catch {
    return new Set();
  }
}
function saveOwned(s: Set<string>) {
  lsSet(OWNED_KEY, [...s]);
}
function loadQueue(): Record<string, number> {
  try {
    return lsGet<Record<string, number>>(QUEUE_KEY, {});
  } catch {
    return {};
  }
}
function saveQueue(q: Record<string, number>) {
  lsSet(QUEUE_KEY, q);
}

const chip = (label: string, cls = '') => h('span', { class: `chip ${cls}` }, label);

interface CatState {
  cat: CatalogData;
  mining: MiningData | null;
  items: CatalogItem[];
  bySlug: Map<string, CatalogItem>;
  owned: Set<string>;
  queue: Record<string, number>;
}

/** Ressources requises pour 1× d'un objet (recette + structure), agrégées par nom. */
function recipeMaterials(slug: string, cat: CatalogData): Map<string, number> {
  const need = new Map<string, number>();
  const recipe = cat.recipes?.[slug];
  if (!recipe) return need;
  for (const ing of recipe.ingredients ?? []) need.set(ing.slug, (need.get(ing.slug) ?? 0) + ing.quantity_scu);
  for (const slot of recipe.structure ?? []) {
    for (const opt of slot.options ?? []) need.set(opt.name, (need.get(opt.name) ?? 0) + opt.quantity_scu);
  }
  return need;
}

/* ---------------- fiche détaillée (fenêtre popup) ---------------- */

function openRecipeModal(it: CatalogItem, st: CatState, refreshBadge: () => void) {
  const body = h('div', {});
  const modal = openModal(it.name, body);

  const parts = catParts(it);
  const bits = [parts.main, parts.sub].filter(Boolean).join(' · ');
  const time = it.craft_time_sec > 0 ? `${Math.round(it.craft_time_sec / 60) || '<1'} min` : '';
  body.append(h('p', { class: 'small muted', style: 'margin-top:0' }, [bits, time].filter(Boolean).join(' · ')));

  /* actions : ajouter au Fabricator + blueprint acquis */
  const actions = h('div', { class: 'toolbar', style: 'align-items:center;gap:12px;margin:10px 0' });
  const addBtn = h('button', { class: 'btn primary', type: 'button' }, '⚒ Ajouter au Fabricator');
  const syncAdd = () => {
    const n = st.queue[it.slug] ?? 0;
    addBtn.textContent = n > 0 ? `⚒ Dans la file (×${n}) — en ajouter` : '⚒ Ajouter au Fabricator';
  };
  addBtn.addEventListener('click', () => {
    st.queue[it.slug] = (st.queue[it.slug] ?? 0) + 1;
    saveQueue(st.queue);
    syncAdd();
    refreshBadge();
  });
  syncAdd();
  actions.append(addBtn);

  const ownedCb = h('input', { type: 'checkbox' }) as HTMLInputElement;
  ownedCb.checked = st.owned.has(it.slug);
  ownedCb.addEventListener('change', () => {
    if (ownedCb.checked) st.owned.add(it.slug);
    else st.owned.delete(it.slug);
    saveOwned(st.owned);
  });
  actions.append(h('label', { class: 'small', style: 'display:flex;align-items:center;gap:6px' }, ownedCb, 'Blueprint acquis'));
  body.append(actions);

  /* recette + qualité + effets + minage */
  body.append(recipeDetail(it.slug, it, st.cat, st.mining));
}

/* ---------------- onglet Catalogue (grille de cartes) ---------------- */

function cataloguePane(pane: HTMLElement, st: CatState, refreshBadge: () => void): void {
  const search = h('input', { class: 'lb-search', type: 'search', placeholder: 'Rechercher par nom, ressource…' }) as HTMLInputElement;
  const catSel = h('select', { class: 'lb-sel' });
  const counter = h('span', { class: 'small muted' }, '');
  const grid = h('div', { class: 'lb-bp-catalog' });
  pane.append(h('h3', {}, 'Catalogue'), h('div', { class: 'toolbar lb-bp-tools' }, search, catSel, counter), grid);

  const cats = [...new Set(st.items.map((it) => catParts(it).main))].sort((a, b) => a.localeCompare(b));
  catSel.append(h('option', { value: '' }, `Toutes catégories (${st.items.length})`));
  for (const c of cats) catSel.append(h('option', { value: c }, c));

  const paint = () => {
    const qn = normalizeName(search.value);
    const cFilter = catSel.value;
    const list = st.items.filter((it) => {
      if (cFilter && catParts(it).main !== cFilter) return false;
      if (!qn) return true;
      const mats = [...recipeMaterials(it.slug, st.cat).keys()].map(normalizeName);
      return normalizeName(it.name).includes(qn) || mats.some((m) => m.includes(qn));
    });
    counter.textContent = `${list.length} affichés`;
    grid.replaceChildren();
    for (const it of list) {
      const owned = st.owned.has(it.slug);
      const n = st.queue[it.slug] ?? 0;
      const mats = [...recipeMaterials(it.slug, st.cat).entries()].slice(0, 3);
      const card = h('div', { class: `lb-mission lb-bp-row${owned ? ' open' : ''}`, style: 'cursor:pointer' },
        h('span', { class: `lb-mark ${owned ? 'ok' : ''}` }, owned ? '✔' : '○'),
        h('span', { class: 'lb-mission-title' }, it.name),
        ...mats.map(([m, q]) => chip(`${m} ${fmtScu(q, 'SCU')}`)),
        it.craft_time_sec > 0 ? chip(`${Math.round(it.craft_time_sec / 60) || '<1'}m`) : '',
      );
      const fabBtn = h('button', { class: 'btn small', type: 'button', title: 'Ajouter au Fabricator' }, n > 0 ? `⚒ ×${n}` : '⚒');
      fabBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        st.queue[it.slug] = (st.queue[it.slug] ?? 0) + 1;
        saveQueue(st.queue);
        fabBtn.textContent = `⚒ ×${st.queue[it.slug]}`;
        refreshBadge();
      });
      card.append(fabBtn);
      card.addEventListener('click', () => openRecipeModal(it, st, refreshBadge));
      grid.append(card);
    }
    if (!list.length) grid.append(h('p', { class: 'small muted' }, 'Aucun blueprint ne correspond.'));
  };
  paint();
  search.addEventListener('input', paint);
  catSel.addEventListener('change', paint);

  /* Focus envoyé par le Journal de bord : ouvre la fiche du blueprint demandé. */
  const focus = lsGet<string>(FOCUS_KEY, '');
  if (focus) {
    lsSet(FOCUS_KEY, '');
    const f = normalizeName(focus);
    const hit = st.items.find((it) => normalizeName(it.name) === f)
      ?? st.items.find((it) => { const n = normalizeName(it.name); return n.includes(f) || f.includes(n); });
    if (hit) openRecipeModal(hit, st, refreshBadge);
    else openModal('Blueprint introuvable', h('div', {},
      h('p', {}, `« ${focus} » n'est pas dans le catalogue des objets craftables.`),
      h('p', { class: 'small muted' }, 'Il est peut-être achetable en boutique, obtenu par événement, ou son nom diffère trop du catalogue.'),
    ));
  }
}

/* ---------------- onglet Fabricator ---------------- */

function fabricatorPane(pane: HTMLElement, st: CatState, refreshBadge: () => void): void {
  const list = h('div', { class: 'lb-bp-list' });
  const totals = h('div', {});
  pane.append(h('h3', {}, 'File Fabricator'), list, h('h4', {}, 'Matériaux requis'), totals);

  const paint = () => {
    const slugs = Object.keys(st.queue).filter((s) => (st.queue[s] ?? 0) > 0);
    list.replaceChildren();
    totals.replaceChildren();

    if (!slugs.length) {
      list.append(h('p', { class: 'small muted' }, 'La file est vide. Ajoute des blueprints depuis le catalogue (bouton ⚒ d\'une carte).'));
      totals.append(h('p', { class: 'small muted' }, 'Aucun matériau requis.'));
      refreshBadge();
      return;
    }

    /* lignes de la file */
    for (const slug of slugs) {
      const it = st.bySlug.get(slug);
      const row = h('div', { class: 'lb-mission' },
        h('span', { class: 'lb-mission-title' }, it?.name ?? slug),
        h('span', { class: 'lb-state' }, `×${st.queue[slug]}`),
      );
      const dec = h('button', { class: 'btn small', type: 'button', title: 'Retirer un exemplaire' }, '−');
      dec.addEventListener('click', () => {
        st.queue[slug] = (st.queue[slug] ?? 1) - 1;
        if (st.queue[slug] <= 0) delete st.queue[slug];
        saveQueue(st.queue);
        paint();
      });
      const del = h('button', {
        class: 'btn small',
        type: 'button',
        title: 'Supprimer de la file',
        style: 'background:var(--red,#e5484d);color:#fff;border-color:var(--red,#e5484d)',
      }, '✕ Supprimer');
      del.addEventListener('click', () => {
        delete st.queue[slug];
        saveQueue(st.queue);
        paint();
      });
      row.append(dec, del);
      list.append(row);
    }

    /* ressources AGRÉGÉES : une ligne par matériau, somme sur toute la file */
    const need = new Map<string, number>();
    for (const slug of slugs) {
      const qty = st.queue[slug];
      for (const [mat, q] of recipeMaterials(slug, st.cat)) {
        need.set(mat, (need.get(mat) ?? 0) + q * qty);
      }
    }
    for (const [mat, q] of [...need.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      totals.append(h('div', { class: 'lb-mine-row' },
        h('span', { class: 'lb-mine-where' }, mat),
        h('span', { class: 'lb-mine-share' }, fmtScu(q, 'SCU')),
      ));
    }
    refreshBadge();
  };
  paint();
}

/* ---------------- vue ---------------- */

export async function renderCraft(container: HTMLElement) {
  clear(container);

  container.append(
    h('h2', {}, 'Craft'),
    h('p', { class: 'small muted' }, 'Catalogue et file Fabricator du plugin ATERRE - Craft — branché sur l’API /sc-craft/v1 du site.'),
  );
  const tabs = h('div', { class: 'toolbar' });
  const pane = h('div', {});
  const msg = h('p', { class: 'small muted' }, 'Chargement du catalogue du site…');
  container.append(tabs, pane);

  let cat: CatalogData;
  try {
    cat = await getJson<CatalogData>('/sc-craft/v1/catalog', { patch: 'LIVE' });
  } catch (e) {
    pane.replaceChildren(h('p', { class: 'small muted' }, `Catalogue indisponible (${e instanceof Error ? e.message : String(e)}). Le plugin ATERRE - Craft Tool du site doit être actif.`));
    return;
  }
  let mining: MiningData | null = null;
  try {
    mining = await getJson<MiningData>('/sc-craft/v1/mining');
  } catch {
    mining = null;
  }

  const st: CatState = {
    cat,
    mining,
    items: (cat.items ?? []).filter((it) => it.is_craftable),
    bySlug: new Map((cat.items ?? []).map((it) => [it.slug, it])),
    owned: loadOwned(),
    queue: loadQueue(),
  };

  let view: 'catalogue' | 'fabricateur' = 'catalogue';
  const tabCat = h('button', { class: 'btn small', type: 'button' }, 'Catalogue');
  const tabFab = h('button', { class: 'btn small', type: 'button' }, 'Fabricateur');
  const refreshBadge = () => {
    const n = Object.values(st.queue).reduce((a, b) => a + Math.max(0, b), 0);
    tabFab.textContent = n > 0 ? `⚒ Fabricateur (${n})` : '⚒ Fabricateur';
    tabCat.className = `btn small${view === 'catalogue' ? ' primary' : ''}`;
    tabFab.className = `btn small${view === 'fabricateur' ? ' primary' : ''}`;
  };
  tabs.append(tabCat, tabFab);

  const renderBody = () => {
    clear(pane);
    if (view === 'catalogue') cataloguePane(pane, st, refreshBadge);
    else fabricatorPane(pane, st, refreshBadge);
  };
  tabCat.addEventListener('click', () => { view = 'catalogue'; renderBody(); });
  tabFab.addEventListener('click', () => { view = 'fabricateur'; renderBody(); });

  refreshBadge();
  renderBody();
}