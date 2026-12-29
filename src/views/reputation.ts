import { invoke } from '@tauri-apps/api/core';
import { open as pickDialog } from '@tauri-apps/plugin-dialog';
import { clear, h, lsGet, lsSet, toast } from '../util';
import { Api } from '../api';
import { ORGS, PRESET_SCALES, RepFaction, addRepPoints, getCatalog, isCatalogOrg, loadRep, repState, saveRep, scaleMetaOf, scaleOf, setCatalog, setRepProgress, setRepRank } from '../reputation';

/* ----------------------------------------------------------------------
   RÉPUTATION : choix du fournisseur de contrat, niveau, points restants
   pour passer au rang suivant. Saisie manuelle (le SDK du jeu n'expose
   pas la réputation) : +X points après une mission.
   ---------------------------------------------------------------------- */

let sel = '';
let appEl: HTMLElement | null = null; // conteneur de la vue (ne JAMAIS utiliser l'id global 'app' : c'est la racine du shell)

const fmt = (n: number) => n.toLocaleString('fr-FR');

/* ------- Calage par capture d'écran de l'écran REP (Print Screen du jeu) ------- */
let shotSrc = '';       // data URL de la dernière capture chargée
let shotPath = '';      // chemin de la capture (vérification)
let shotAuto: number | null = null; // % de la barre détecté automatiquement (analyse de pixels)
let shotClicks: number[] = []; // mode manuel de secours : 1: bord gauche, 2: bord droit, 3: bout du remplissage

const SHOT_DIR_KEY = 'aterre_rep_shots_dir';

function shotPct(): number | null {
  if (shotClicks.length < 3) return null;
  const [a, b, c] = shotClicks;
  const span = b - a;
  if (span < 2) return null;
  return Math.min(100, Math.max(0, Math.round(((c - a) / span) * 100)));
}

/** Analyse les pixels de la capture : ancre sur les segments de remplissage (bleu clair/vert de l'UI),
 *  échantillonne la couleur réelle de la piste juste après le segment pour mesurer la barre complète,
 *  puis retient la barre partiellement remplie (le rang courant). */
function detectBarPct(img: HTMLImageElement): number | null {
  const w = img.naturalWidth, hgt = img.naturalHeight;
  if (!w || !hgt) return null;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = hgt;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  let d: Uint8ClampedArray;
  try { d = ctx.getImageData(0, 0, w, hgt).data; } catch { return null; }
  // Remplissage : bleu clair (saturé) OU vert vif de l'UI. Piste crédible : slate peu saturé, assez claire.
  const isFill = (i: number): boolean => { const r = d[i], g = d[i + 1], b = d[i + 2]; return (b > 110 && b > r + 45 && g > 55) || (g > 90 && g > r + 35 && g >= b - 10); };
  const isTrackish = (i: number): boolean => { const r = d[i], g = d[i + 1], b = d[i + 2]; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx - mn < 50 && mx >= 70 && mx < 200; };
  const close = (i: number, r0: number, g0: number, b0: number): boolean => Math.abs(d[i] - r0) <= 28 && Math.abs(d[i + 1] - g0) <= 28 && Math.abs(d[i + 2] - b0) <= 28;
  const yStep = Math.max(1, Math.round(hgt / 1000));
  const xStep = w > 2200 ? 2 : 1;
  type Cand = { y: number; len: number; f: number };
  const cands: Cand[] = [];
  for (let y = 0; y < hgt; y += yStep) {
    let runStart = -1, runLen = 0;
    for (let x = 0; x <= w; x += xStep) {
      const isF = x < w && isFill((y * w + x) * 4);
      if (isF) { if (runStart < 0) runStart = x; runLen++; continue; }
      if (runStart >= 0) {
        if (runLen * xStep >= 8) { // segment de remplissage exploitable (bruit < 8 px ignoré)
          const fPx = runLen * xStep;
          // Couleur de référence de la piste : échantillonnée juste après le segment (si crédible,
          // c.-à-d. plus claire qu'un fond de tuile mais plus sombre que le remplissage)
          const mi = (y * w + (runStart + (runLen >> 1) * xStep)) * 4;
          const fillMax = Math.max(d[mi], d[mi + 1], d[mi + 2]);
          const si = (y * w + Math.min(w - 1, runStart + fPx + 4 * xStep)) * 4;
          let ref: [number, number, number] | null = null;
          if (isTrackish(si) && Math.max(d[si], d[si + 1], d[si + 2]) >= fillMax * 0.38) ref = [d[si], d[si + 1], d[si + 2]];
          let L = runStart, R = runStart + fPx - xStep;
          if (ref) {
            while (R + xStep < w && close((y * w + R + xStep) * 4, ref[0], ref[1], ref[2])) R += xStep;
            while (L - xStep >= 0 && close((y * w + L - xStep) * 4, ref[0], ref[1], ref[2])) L -= xStep;
          }
          const len = R - L + xStep;
          // ancré à gauche (le rang se remplit depuis la gauche, petites fuites tolérées) et assez long
          if (len >= 100 && runStart - L <= Math.max(8, Math.round(len * 0.06))) cands.push({ y, len, f: fPx });
        }
        runStart = -1; runLen = 0;
      }
    }
  }
  if (!cands.length) return null;
  const ratio = (c: Cand) => c.f / c.len;
  const fulls = cands.filter((c) => ratio(c) >= 0.9);
  // Barres partielles : ni vides, ni (quasi) pleines — les quasi-pleines sont des liserés lumineux de l'UI
  const partial = cands.filter((c) => { const r = ratio(c); return r > 0.02 && r < 0.9; });
  if (!partial.length) return null;
  // Regroupe par longueur (les barres de rang d'une même grille ont la même longueur)
  const groups: Cand[][] = [];
  for (const c of partial) {
    const g = groups.find((gr) => gr.some((o) => Math.abs(o.len - c.len) <= c.len * 0.08));
    if (g) g.push(c); else groups.push([c]);
  }
  // Priorité : groupe aligné sur une barre pleine (même longueur ou même bande de lignes), sinon le plus haut à l'écran
  let best = groups[0];
  const aligned = (g: Cand[]): boolean => fulls.some((o) => Math.abs(o.len - g[0].len) <= g[0].len * 0.08 || Math.abs(o.y - g[0].y) <= 24);
  for (const g of groups) {
    if (aligned(g) && !aligned(best)) best = g;
    else if (aligned(g) === aligned(best) && g[0].y < best[0].y) best = g;
  }
  const rows = best.map((c) => ratio(c)).sort((a, b) => a - b);
  const pct = Math.round(rows[Math.floor(rows.length / 2)] * 100);
  return pct > 0 && pct < 100 ? pct : null;
}

function buildShotBlock(f: RepFaction): HTMLElement {
  const folder = h('input', { type: 'text', value: lsGet<string>(SHOT_DIR_KEY, ''), placeholder: 'Dossier Screenshots du jeu (vide = détection auto)' });
  folder.addEventListener('change', () => lsSet(SHOT_DIR_KEY, folder.value.trim()));
  const pickBtn = h('button', { class: 'btn small', type: 'button', onclick: async () => {
    const d = await pickDialog({ directory: true, title: 'Dossier Screenshots de Star Citizen' });
    if (typeof d === 'string') { folder.value = d; lsSet(SHOT_DIR_KEY, d); }
  } }, 'Choisir…');
  const grabBtn = h('button', { class: 'btn small', type: 'button', onclick: async () => {
    grabBtn.disabled = true;
    try {
      const r = await invoke<{ path: string; data: string }>('latest_screenshot', { dir: folder.value.trim() || null });
      if (!r) { toast('Aucune capture trouvée — vérifie le dossier.'); }
      else {
        shotSrc = r.data; shotPath = r.path; shotClicks = []; shotAuto = null;
        const im = new Image();
        im.onload = () => { shotAuto = detectBarPct(im); paint(); };
        im.onerror = () => { toast('Image illisible.'); paint(); };
        im.src = r.data;
      }
    } catch (e) { toast(`Capture illisible : ${String(e)}`); }
    grabBtn.disabled = false;
    paint();
  } }, '📷 Dernière capture');

  const imgWrap = h('div', { class: 'rep-shot' });
  if (shotSrc) {
    const img = h('img', { src: shotSrc, alt: 'Capture écran REP' });
    img.addEventListener('click', (ev) => {
      const x = Math.round((ev as MouseEvent).offsetX);
      if (shotClicks.length >= 3) shotClicks = [];
      shotAuto = null; // un clic passe en mode manuel
      shotClicks.push(x);
      paint();
    });
    imgWrap.append(img);
    shotClicks.forEach((x) => imgWrap.append(h('i', { class: 'rep-shot-mark', style: `left:${x}px` })));
  }

  // Résultat automatique : % de barre détecté → points déduits des seuils réels
  const stAuto = repState(f.id)!;
  const span = stAuto.next ? stAuto.next.points - stAuto.rank.points : 0;
  const autoPts = shotAuto === null || !stAuto.next ? null : Math.round(stAuto.rank.points + (shotAuto / 100) * span);
  const autoRemaining = autoPts === null || !stAuto.next ? null : Math.max(0, stAuto.next.points - autoPts);
  const autoRow = shotAuto === null ? null : h('div', { class: 'rep-row' },
    h('div', { class: 'field grow' },
      `📊 Barre détectée : ${shotAuto} % remplie → « ${stAuto.rank.name} » ≈ ${fmt(autoPts!)} pts`,
      autoRemaining !== null ? h('div', { class: 'muted small' }, `Encore ${fmt(autoRemaining)} pts avant « ${stAuto.next!.name} »`) : null,
      h('div', { class: 'rep-bar' }, h('i', { style: `width:${shotAuto}%` }))),
    h('button', { class: 'btn small primary', type: 'button', onclick: () => { setRepProgress(f.id, shotAuto!); shotAuto = null; paint(); } },
      `✓ Appliquer ${shotAuto} %`),
  );
  const manualRow = shotPct() === null ? null : h('div', { class: 'rep-row' },
    h('div', { class: 'field grow' }, `Mode manuel : ≈ ${shotPct()} %`),
    h('button', { class: 'btn small primary', type: 'button', onclick: () => { setRepProgress(f.id, shotPct()!); shotClicks = []; paint(); } },
      `✓ Appliquer ${shotPct()} %`),
    h('button', { class: 'btn small', type: 'button', onclick: () => { shotClicks = []; paint(); } }, 'Recommencer'),
  );

  return h('details', { class: 'rep-edit' }, h('summary', {}, '📷 Caler avec une capture d\'écran (détection automatique)'),
    h('div', { class: 'rep-note muted small' },
      'Affiche l\'écran REP de la faction en jeu, fais un Print Screen, puis charge la dernière capture : ',
      'l\'app mesure la barre partiellement remplie (ton rang courant) et en déduit les points d\'après les seuils officiels. ',
      'Un clic sur l\'image passe en mode manuel (3 clics).'),
    h('div', { class: 'rep-row' }, h('div', { class: 'field grow' }, 'Dossier des captures', folder), pickBtn, grabBtn),
    shotSrc ? h('p', { class: 'muted small' }, `Source : ${shotPath}`) : null,
    shotClicks.length ? h('p', { class: 'muted small' }, `Mode manuel — clic ${shotClicks.length + 1} sur 3`) : null,
    imgWrap,
    autoRow,
    manualRow,
  );
}

function saveSel(f: RepFaction | undefined) {
  if (f) sel = f.id;
}

function factionCard(f: RepFaction): HTMLElement {
  const st = repState(f.id)!;
  const pct = Math.round(st.frac * 100);
  const nextLine = st.maxed
    ? h('div', { class: 'rep-next ok-text' }, '✦ Rang maximal atteint')
    : h('div', { class: 'rep-next' },
        h('b', { class: 'rep-next-pts' }, `${fmt(st.remaining)} pts`),
        ' restants avant ', h('b', {}, st.next!.name), ` (${fmt(st.next!.points)} pts)`);

  const add = (delta: number) => () => { addRepPoints(f.id, delta); paint(); };

  const quick = h('div', { class: 'rep-quick' },
    ...[50, 500, 1000, 2000].flatMap((d) => [
      h('button', { class: 'btn small', type: 'button', onclick: add(d) }, `+${d}`),
      h('button', { class: 'btn small danger', type: 'button', onclick: add(-d), title: 'Retirer (ex. perte de rep, erreur de saisie)' }, `−${d}`),
    ]),
  );

  const custom = h('input', { type: 'number', placeholder: 'Points gagnés (négatif = retrait, ex. −12 500)' });
  const addCustom = h('button', { class: 'btn small primary', type: 'button', onclick: () => {
    const v = Math.round(Number(custom.value));
    if (!Number.isFinite(v) || v === 0) return;
    addRepPoints(f.id, v);
    custom.value = '';
    paint();
  } }, 'Appliquer');

  const exact = h('input', { type: 'number', min: '0', value: String(f.points) });
  const setExact = h('button', { class: 'btn small', type: 'button', onclick: () => {
    const v = Math.max(0, Math.round(Number(exact.value)));
    if (!Number.isFinite(v)) return;
    const list = loadRep();
    const ff = list.find((x) => x.id === f.id);
    if (ff) { ff.points = v; saveRep(list); }
    paint();
  } }, '= Définir');

  // Le jeu n'affiche jamais de points (écran REP : statut, rangs, barres) :
  // on cale le suivi sur le rang tenu, puis on affine avec la barre du rang.
  // Tuiles façon écran REP : carré, nom du rang, barre de progression — un clic cale le rang.
  const ranks = [...f.ranks].sort((a, b) => a.points - b.points);
  const tiles = h('div', { class: 'rep-tiles' },
    ...ranks.map((r, k) => {
      const done = k < st.rankIndex;
      const cur = k === st.rankIndex; // comparaison par index : st.rank vient d'un autre chargement (références différentes)
      const fill = done ? 100 : cur ? pct : 0;
      return h('button', {
        class: `rep-tile${cur ? ' cur' : ''}${done ? ' done' : ''}${k > st.rankIndex ? ' locked' : ''}`,
        type: 'button',
        title: done
          ? `${r.name} — rang atteint (${fmt(r.points)} pts)`
          : cur
            ? `${r.name} — rang courant, ${pct} % de la barre`
            : `${r.name} — verrouillé (${fmt(r.points)} pts requis) · clic pour caler le suivi sur ce rang`,
        onclick: () => { setRepRank(f.id, r.points); paint(); },
      },
        h('span', { class: 'rep-tile-num' }, String(k + 1).padStart(2, '0')),
        h('span', { class: 'rep-tile-name' }, r.name),
        h('span', { class: 'rep-tile-bar' }, h('i', { style: `width:${fill}%` })),
        h('span', { class: 'rep-tile-pts' }, done ? `✓ ${fmt(r.points)} pts` : `${fmt(r.points)} pts`),
      );
    }),
  );

  // Curseur manuel : on le place pour reproduire la barre du jeu, l'app en déduit les points
  const slider = h('input', { type: 'range', min: '0', max: '100', value: String(pct) });
  const sliderVal = h('span', { class: 'muted small' }, `${pct} %`);
  slider.addEventListener('input', () => { sliderVal.textContent = `${slider.value} %`; });
  slider.addEventListener('change', () => { setRepProgress(f.id, Number(slider.value)); paint(); });
  const sliderRow = h('div', { class: 'rep-row' },
    h('div', { class: 'field grow' }, 'Curseur — reproduis la barre du rang en jeu', slider), sliderVal,
  );

  // Faction connue dont les rangs ne sont pas la grille officielle : proposer le calage en un clic
  const official = scaleOf(f.name);
  const same = official && official.length === f.ranks.length && official.every((r, k) => r.name === f.ranks[k]?.name && r.points === f.ranks[k]?.points);
  const gridHint = official && !same ? h('div', { class: 'rep-row' },
    h('div', { class: 'field grow' }, `⚠ Les rangs ne correspondent pas à la grille officielle de « ${f.name} »`),
    h('button', { class: 'btn small primary', type: 'button', title: 'Remplace les rangs par les valeurs extraites du jeu (les points ne changent pas)', onclick: () => {
      f.ranks = official.map((r) => ({ ...r }));
      saveRep(loadRep());
      paint();
    } }, '✓ Appliquer la grille officielle'),
  ) : null;

  return h('section', { class: 'rep-card' },
    h('header', { class: 'rep-head' },
      h('h3', {}, f.name),
      h('span', { class: 'rep-rank' }, st.rank.name),
    ),
    gridHint,
    h('div', { class: 'rep-bar' }, h('i', { style: `width:${pct}%` })),
    nextLine,
    h('div', { class: 'rep-meta muted small' }, `${fmt(f.points)} pts · rang ${st.rankIndex + 1}/${st.rankCount} · progression ${pct} %`),
    tiles,
    quick,
    sliderRow,
    h('div', { class: 'rep-row' }, h('div', { class: 'field grow' }, 'Gain / perte de la mission (négatif = retrait)', custom), addCustom),
    h('div', { class: 'rep-row' }, h('div', { class: 'field grow' }, 'Total exact (resynchronisation)', exact), setExact),
  );
}

function ranksEditor(f: RepFaction): HTMLElement {
  const rows = f.ranks.map((r, k) => {
    const name = h('input', { type: 'text', value: r.name });
    name.addEventListener('change', () => { f.ranks[k].name = name.value.trim() || `Rang ${k + 1}`; saveRep(loadRep()); paint(); });
    const pts = h('input', { type: 'number', min: '0', value: String(r.points) });
    pts.addEventListener('change', () => { f.ranks[k].points = Math.max(0, Math.round(Number(pts.value) || 0)); saveRep(loadRep()); paint(); });
    const del = h('button', { class: 'btn small danger', type: 'button', onclick: () => {
      if (f.ranks.length <= 1) return;
      f.ranks.splice(k, 1);
      saveRep(loadRep());
      paint();
    } }, '✕');
    return h('div', { class: 'rep-row' }, h('div', { class: 'field grow' }, `Rang ${k + 1} — nom`, name), h('div', { class: 'field' }, 'Points requis', pts), del);
  });
  const addRank = h('button', { class: 'btn small', type: 'button', onclick: () => {
    const last = f.ranks[f.ranks.length - 1];
    f.ranks.push({ name: `Rang ${f.ranks.length + 1}`, points: (last?.points ?? 0) + 5_000 });
    saveRep(loadRep());
    paint();
  } }, '+ Ajouter un rang');
  const presets = h('div', { class: 'rep-quick' },
    ...PRESET_SCALES.map((p) => h('button', { class: 'btn small', type: 'button', title: 'Remplace les rangs actuels par les valeurs extraites des fichiers du jeu', onclick: () => {
      f.ranks = p.ranks.map((r) => ({ ...r }));
      saveRep(loadRep());
      paint();
    } }, p.label)),
  );
  return h('details', { class: 'rep-edit' }, h('summary', {}, 'Paliers & factions (grilles officielles ou ajustement manuel)'),
    h('div', { class: 'rep-note muted small' },
      'Grilles préremplies avec les valeurs extraites des fichiers du jeu (v5.0) — ajustez manuellement si un patch les change. ',
      'La saisie « Total exact » permet de resynchroniser après une perte de rep.'),
    presets,
    ...rows, addRank);
}

/** Synchro du catalogue avec le plugin WordPress « ATERRE Reputation » (échelles + organisations). */
async function syncCatalog(msg: HTMLElement | null, manual: boolean): Promise<void> {
  const btn = msg?.parentElement?.querySelector('button') as HTMLButtonElement | null;
  if (btn) btn.disabled = true;
  try {
    const { data, stale } = await Api.repOrgs();
    if (data?.scales?.length && data?.orgs?.length) {
      setCatalog({ version: data.version, updated: data.updated, scales: data.scales, orgs: data.orgs });
      if (msg) msg.textContent = `✓ Catalogue « ATERRE Reputation » v${data.version} — ${data.orgs.length} organisations${stale ? ' (copie locale)' : ''}`;
      paint();
      return;
    }
    throw new Error('réponse incomplète');
  } catch (e) {
    if (msg && manual) msg.textContent = `⚠ Synchro impossible (${String(e).replace('Error: ', '').slice(0, 70)}) — données embarquées utilisées`;
  } finally {
    if (btn) btn.disabled = false;
  }
}

let autoSyncDone = false;

function paint() {
  const app = appEl;
  if (!app) return;
  const list = loadRep();
  const f = list.find((x) => x.id === sel) ?? list[0];
  saveSel(f);

  // Menu déroulant : toutes les organisations qui donnent des contrats, regroupées par échelle
  const cat = getCatalog();
  const select = h('select', { class: 'rep-select' });
  const groups = new Map<string, RepFaction[]>();
  for (const x of list) {
    const label = scaleMetaOf(x.name) ?? 'Autres / personnalisées';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(x);
  }
  for (const label of [...cat.scales.map((s) => s.label), 'Autres / personnalisées']) {
    const fs = groups.get(label);
    if (!fs?.length) continue;
    const og = h('optgroup', { label });
    for (const x of fs) og.append(h('option', { value: x.id, ...(x.id === f?.id ? { selected: 'selected' } : {}) }, x.name + (x.points > 0 ? ` — ${fmt(x.points)} pts` : ' (non renseignée)')));
    select.append(og);
  }
  select.addEventListener('change', () => { sel = select.value; paint(); });
  const giverRow = h('div', { class: 'rep-row' }, h('div', { class: 'field grow' }, 'Donneur de mission', select));

  // Synchro du catalogue avec le site (plugin ATERRE Reputation)
  const syncMsg = h('span', { class: 'muted small' }, `Catalogue « ATERRE Reputation » ${cat.version} — ${cat.orgs.length} organisations`);
  const syncBtn = h('button', { class: 'btn small', type: 'button', onclick: () => { syncMsg.textContent = 'Synchronisation…'; syncCatalog(syncMsg, true); } }, '↻ Synchroniser');
  const syncRow = h('div', { class: 'rep-sync' }, syncBtn, syncMsg);

  // Ajout manuel (organisation absente du catalogue : nouveau patch, faction rare…)
  const addFac = h('input', { type: 'text', list: 'aterre-orgs', placeholder: 'Organisation absente du catalogue (ex. nouvelle faction)…' });
  addFac.append(h('datalist', { id: 'aterre-orgs' }, ...ORGS.map((o) => h('option', { value: o.name }))));
  const addFacBtn = h('button', { class: 'btn small', type: 'button', onclick: () => {
    const name = addFac.value.trim();
    if (!name) return;
    const l = loadRep();
    if (l.some((x) => x.name.toLowerCase() === name.toLowerCase())) { toast('Déjà suivie.'); return; }
    const ranks = scaleOf(name) ?? l[0]?.ranks.map((r) => ({ ...r })) ?? [];
    l.push({ id: `f${Date.now().toString(36)}`, name, points: 0, ranks });
    saveRep(l);
    sel = l[l.length - 1].id;
    paint();
  } }, '+ Ajouter à la main');

  // Suppression réservée aux factions personnalisées : les organisations du catalogue
  // se resynchronisent du site et reviendraient de toute façon au prochain démarrage.
  const delFac = f && !isCatalogOrg(f)
    ? h('button', { class: 'btn small danger', type: 'button', onclick: () => {
        const l = loadRep().filter((x) => x.id !== f.id);
        saveRep(l);
        sel = l[0]?.id ?? '';
        paint();
      } }, `Supprimer « ${f.name} »`)
    : f && f.points > 0
      ? h('button', { class: 'btn small', type: 'button', onclick: () => {
          const l = loadRep();
          const ff = l.find((x) => x.id === f.id);
          if (ff) { ff.points = 0; saveRep(l); }
          paint();
        } }, '↺ Remettre à zéro')
      : null;

  const editName = f ? (() => {
    const inp = h('input', { type: 'text', value: f.name });
    inp.addEventListener('change', () => {
      const v = inp.value.trim();
      if (!v) return;
      const l = loadRep();
      const ff = l.find((x) => x.id === f.id);
      if (ff) { ff.name = v; saveRep(l); sel = ff.id; }
      paint();
    });
    return h('div', { class: 'rep-row' }, h('div', { class: 'field grow' }, 'Renommer la faction', inp));
  })() : null;

  app.replaceChildren(
    h('div', { class: 'rep-view' },
      h('h2', {}, 'Suivi des réputations'),
      h('p', { class: 'muted small' }, 'Toutes les organisations qui donnent des contrats sont listées (données 5.0 synchronisées du site). Sélectionne le donneur de mission, cale ton rang sur une tuile ou saisis tes points après chaque mission : l\'app calcule le rang, la progression et ce qui manque pour le suivant.'),
      syncRow,
      giverRow,
      f ? factionCard(f) : h('p', { class: 'muted' }, 'Aucune faction configurée.'),
      f ? buildShotBlock(f) : null,
      editName,
      f ? ranksEditor(f) : null,
      h('div', { class: 'rep-row' }, h('div', { class: 'field grow' }, 'Ajouter une organisation à la main', addFac), addFacBtn),
      delFac,
    ),
  );
}

export function renderReputation(container: HTMLElement) {
  clear(container);
  appEl = h('div', { class: 'rep-app' });
  container.append(appEl);
  paint();
  if (!autoSyncDone) { autoSyncDone = true; syncCatalog(null, false); }
}
