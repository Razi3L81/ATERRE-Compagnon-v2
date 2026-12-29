import { Api, LnShip } from '../api';
import { clear, debounce, h, norm, openModal } from '../util';
import { hiddenModules } from '../modules';
import { renderShipsBody } from './ships';

const nf = new Intl.NumberFormat('fr-FR');
const N = (v: number | null | undefined): string => (v === null || v === undefined ? '—' : nf.format(v));

/* Vue « Vaisseaux & Loaners » : catalogue complet (specs, armement, boucliers, prix, peintures,
 * équipement) et matrice des vaisseaux de prêt, alimentés par le plugin WordPress
 * ATERRE – Loaners RSI (API /aterre-loaners/v1). */

const CATS: { k: string; label: string }[] = [
  { k: 'ship', label: 'Vaisseaux' },
  { k: 'ground', label: 'Véhicules' },
  { k: 'suit', label: 'Combinaisons' },
  { k: 'gravlev', label: 'Surcousses' },
];

function spec(label: string, value: string): HTMLElement {
  return h('div', { class: 'shp-spec' }, h('span', {}, label), h('b', {}, value));
}

export async function renderLoaners(container: HTMLElement) {
  clear(container);
  const page = h('div', { class: 'view' });
  container.append(page);

  // ---- Onglets ----
  const showPrices = !hiddenModules().includes('ships');
  const tabShips = h('button', { class: 'btn small primary', type: 'button' }, 'Vaisseaux');
  const tabPrices = h('button', { class: 'btn small', type: 'button' }, 'Prix');
  const tabMatrix = h('button', { class: 'btn small', type: 'button' }, 'Loaners');
  const body = h('div');
  page.append(
    h('header', { class: 'view-head' }, h('div', {},
      h('div', { class: 'eyebrow' }, 'Catalogue Star Citizen'),
      h('h1', {}, 'Vaisseaux & Loaners'),
      h('p', { class: 'muted' }, 'Fiches complètes, vaisseaux de prêt, prix et équipement — synchronisés du site via le plugin ATERRE – Loaners RSI.'))),
    body,
  );
  const setTab = (tab: 'ships' | 'prices' | 'matrix') => {
    tabShips.className = `btn small${tab === 'ships' ? ' primary' : ''}`;
    tabPrices.className = `btn small${tab === 'prices' ? ' primary' : ''}`;
    tabMatrix.className = `btn small${tab === 'matrix' ? ' primary' : ''}`;
  };

  // ================= Onglet VAISSEAUX =================
  const renderShipsTab = async () => {
    setTab('ships');
    clear(body);
    const info = h('p', { class: 'info-bar' }, 'Chargement du catalogue…');
    const grid = h('div', { class: 'shp-grid' });
    const search = h('input', { type: 'search', placeholder: 'Nom, rôle, fabricant (ex. Cutlass, cargo, Aegis)…', autocomplete: 'off' });
    const selCat = h('select', {}, ...[{ k: '', label: 'Toutes catégories' }, ...CATS].map((c) => h('option', { value: c.k }, c.label)));
    const selMf = h('select', {}, h('option', { value: '' }, 'Tous les fabricants'));
    body.append(h('div', { class: 'toolbar' }, search, selCat, selMf), info, grid);

    let data: { ships: LnShip[]; updated: number } | null = null;
    try {
      const r = await Api.lnShips();
      data = r.data;
      if (r.stale) info.textContent = 'Catalogue hors-ligne (dernière copie).';
    } catch (e) {
      info.replaceChildren(h('span', { class: 'error' }, `Catalogue indisponible : ${e instanceof Error ? e.message : String(e)}`));
      return;
    }
    const ships = data!.ships;

    const mfs = [...new Set(ships.map((s) => s.mf.name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    mfs.forEach((m) => selMf.append(h('option', { value: m }, m)));

    const openShip = async (s: LnShip) => {
      // Fiche en popup par-dessus la grille (fermeture ×, Escape ou clic hors de la fiche)
      const card = h('section', { class: 'rep-card' }, h('p', { class: 'muted' }, `Chargement de ${s.name}…`));
      openModal(s.name, card);
      const specs = h('div', { class: 'shp-specs' },
        spec('Équipage', `${s.crew.min ?? 0}–${s.crew.max ?? 0}`),
        spec('Cargo', `${N(s.cargo)} SCU`),
        spec('Longueur', `${N(s.dim.l)} m`),
        spec('Masse', `${N(s.mass)} kg`),
        spec('Vitesse SCM', `${N(s.speed.scm)} m/s`),
        spec('Vitesse max', `${N(s.speed.max)} m/s`),
        spec('0 → SCM', s.speed.z2scm ? `${N(s.speed.z2scm)} s` : '—'),
        spec('Bouclier', s.shield.hp ? `${N(s.shield.hp)} hp${s.shield.face ? ` · ${s.shield.face}` : ''}` : '—'),
        spec('Régén. bouclier', s.shield.regen ? `${N(s.shield.regen)}/s` : '—'),
        spec('DPS total', N(s.wpn.dps)),
        spec('DPS pilote', N(s.wpn.pilot)),
        spec('DPS tourelles', N(s.wpn.turret)),
        spec('Quantum', s.qd.speed ? `${N(s.qd.speed)} m/s` : '—'),
        spec('Rayon quantum', s.qd.range ? `${N(s.qd.range)} Gm` : '—'),
        spec('Carburant', s.fuel.cap ? `${N(s.fuel.cap)}` : '—'),
        spec('Assurance', s.ins.claim ? `${N(s.ins.claim)} min` : '—'),
        ...(/^(ship|gravlev)$/.test(s.cat) && s.drive.kph ? [spec('Au sol', `${N(s.drive.kph)} km/h`)] : []),
      );
      const rows = (title: string, arr: { t: string; loc: string; price: number }[]): HTMLElement =>
        h('div', { class: 'shp-prices' },
          h('h4', {}, title),
          arr.length
            ? h('div', { class: 'chips' }, ...arr.slice(0, 6).map((b) => h('span', { class: 'chip' }, `${b.t} (${b.loc || '?'}) — ${nf.format(b.price)} aUEC`)))
            : h('p', { class: 'muted small' }, 'Aucune source en jeu connue.'),
        );
      clear(card);
      const parts: (Node | null)[] = [
        s.img.orig ? h('img', { src: s.img.orig, alt: s.name, class: 'shp-img' }) : null,
        s.desc ? h('p', { class: 'muted' }, s.desc) : null,
        specs,
        s.loaners.length
          ? h('div', {}, h('h4', {}, 'Vaisseaux de prêt'), h('div', { class: 'chips' }, ...s.loaners.map((l) => h('span', { class: 'chip ok' }, l.n))))
          : null,
        rows('Achat en jeu', s.buy),
        rows('Location en jeu', s.rent),
        s.pledge.msrp
          ? h('p', { class: 'muted small' }, `Pledge : ${N(s.pledge.msrp)} $ USD${s.pledge.warbond ? ` (warbond ${N(s.pledge.warbond)} $)` : ''}${s.pledge.url ? ' · ' : ''}`, s.pledge.url ? h('a', { href: s.pledge.url, target: '_blank', rel: 'noopener' }, 'fiche store RSI') : null)
          : null,
        s.wpn.list.length ? h('div', {}, h('h4', {}, 'Armement'),
          h('div', { class: 'chips' }, ...s.wpn.list.map((w) => h('span', { class: 'chip' }, `${w.n}${w.dps ? ` — ${N(w.dps)} DPS` : ''}`)))) : null,
        s.wpn.missiles.length ? h('div', {}, h('h4', {}, 'Missiles'),
          h('div', { class: 'chips' }, ...s.wpn.missiles.map((m) => h('span', { class: 'chip' }, `${m.count}× ${m.n}${m.dmg ? ` — ${N(m.dmg)} dmg` : ''}`)))) : null,
        s.comps.length ? h('div', {}, h('h4', {}, 'Composants installés'),
          h('table', { class: 'shp-table' },
            h('thead', {}, h('tr', {}, h('th', {}, 'Type'), h('th', {}, 'Modèle'), h('th', {}, 'Taille'), h('th', {}, 'Qté'), h('th', {}, 'Fabricant'))),
            h('tbody', {}, ...s.comps.map((c) => h('tr', {},
              h('td', {}, c.type), h('td', {}, c.name), h('td', {}, c.size || '—'), h('td', {}, String(c.qty)), h('td', {}, c.mf || '—')))))) : null,
      ];
      card.append(...parts.filter((p): p is Node => p !== null));

      // Équipement + peintures : fetch à la demande (cache 24 h côté site)
      try {
        const d = await Api.lnShip(s.id);
        const extra: HTMLElement[] = [];
        if (d.loadout.length) extra.push(h('div', {}, h('h4', {}, 'Équipement installé (ports)'),
          h('div', { class: 'chips' }, ...d.loadout.map((l) => h('span', { class: 'chip' }, `${l.label || l.type}: ${l.name}${l.size ? ` (S${l.size})` : ''}`)))));
        if (d.paints.length) extra.push(h('div', {}, h('h4', {}, 'Peintures'),
          h('div', { class: 'chips' }, ...d.paints.map((p) => h('span', {
            class: `chip${p.status === 'game' ? ' ok' : p.status === 'pledge' ? '' : ' off'}`,
            title: p.shops.length ? `Achetable en jeu : ${p.shops.map((x) => `${x.t} — ${nf.format(x.price)} aUEC`).join(', ')}` : p.status === 'pledge' ? 'Disponible sur le store RSI' : 'Source inconnue',
          }, p.name)))),
        );
        if (d.errors.length) extra.push(h('p', { class: 'muted small' }, d.errors.join(' · ')));
        if (extra.length) card.append(...extra);
      } catch { /* détail optionnel : on laisse la fiche de base */ }
    };

    const draw = () => {
      clear(grid);
      const f = norm(search.value);
      const cat = selCat.value, mf = selMf.value;
      const rows = ships.filter((s) =>
        (!cat || s.cat === cat) && (!mf || s.mf.name === mf) &&
        (!f || norm(s.name).includes(f) || norm(s.role).includes(f) || norm(s.career).includes(f) || norm(s.mf.name).includes(f)));
      info.replaceChildren(`${rows.length} fiche${rows.length > 1 ? 's' : ''} sur ${ships.length}${data!.updated ? ` · synchronisé du ${new Date(data!.updated * 1000).toLocaleDateString('fr-FR')}` : ''}`);
      if (!rows.length) { grid.append(h('p', { class: 'muted' }, 'Aucun résultat.')); return; }
      for (const s of rows) {
        grid.append(h('button', {
          class: 'shp-card', type: 'button', onclick: () => void openShip(s),
        },
          s.img.thumb ? h('img', { src: s.img.thumb, alt: s.name, loading: 'lazy' }) : h('span', { class: 'shp-noimg' }, '🚀'),
          h('h4', {}, s.name),
          h('span', { class: 'muted small' }, [s.mf.code, s.role || s.career, s.size ? `taille ${s.size}` : ''].filter(Boolean).join(' · ')),
        ));
      }
    };
    search.addEventListener('input', debounce(draw, 150));
    selCat.addEventListener('change', draw);
    selMf.addEventListener('change', draw);
    draw();
  };

  // ================= Onglet PRIX (boutiques en jeu, données UEX du bridge) =================
  const renderPricesTab = async () => {
    setTab('prices');
    clear(body);
    await renderShipsBody(body);
  };

  // ================= Onglet LOANERS (matrice RSI) =================
  const renderMatrixTab = async () => {
    setTab('matrix');
    clear(body);
    const info = h('p', { class: 'info-bar' }, 'Chargement…');
    const list = h('div', { class: 'ln-list' });
    const input = h('input', { type: 'search', placeholder: 'Ton vaisseau ou un vaisseau de prêt (ex. Idris, Hammerhead)…', autocomplete: 'off' });
    body.append(h('div', { class: 'toolbar' }, input), info, list);
    let data: Awaited<ReturnType<typeof Api.loaners>>['data'] | null = null;
    try {
      const r = await Api.loaners();
      data = r.data;
      if (r.stale) info.textContent = 'Données hors-ligne (dernière copie).';
    } catch (e) {
      info.replaceChildren(h('span', { class: 'error' }, `Matrice indisponible : ${e instanceof Error ? e.message : String(e)}`));
      return;
    }
    const draw = () => {
      clear(list);
      const f = norm(input.value);
      const rows = data!.rows.filter((r) => !f || norm(r.ship).includes(f) || r.loaners.some((l) => norm(l).includes(f)));
      info.replaceChildren(
        `${rows.length} vaisseau${rows.length > 1 ? 'x' : ''} sur ${data!.rows.length}`,
        data!.updated ? ` · Dernière mise à jour RSI : ${data!.updated}` : '',
        data!.source === 'snapshot' ? ' · copie de secours' : '',
      );
      if (!rows.length) { list.append(h('p', { class: 'muted' }, 'Aucun vaisseau ne correspond.')); return; }
      for (const r of rows) {
        list.append(h('div', { class: 'ln-row' }, h('div', { class: 'ln-ship' }, r.ship), h('div', { class: 'chips' }, ...r.loaners.map((l) => h('span', { class: 'chip' }, l)))));
      }
    };
    input.addEventListener('input', debounce(draw, 150));
    draw();
  };

  tabShips.addEventListener('click', () => void renderShipsTab());
  if (showPrices) tabPrices.addEventListener('click', () => void renderPricesTab());
  tabMatrix.addEventListener('click', () => void renderMatrixTab());
  const tabs = showPrices ? [tabShips, tabPrices, tabMatrix] : [tabShips, tabMatrix];
  body.before(h('div', { class: 'rep-tabs' }, ...tabs));
  await renderShipsTab();
}
