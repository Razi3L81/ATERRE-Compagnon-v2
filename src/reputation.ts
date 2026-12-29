import { lsGet, lsSet } from './util';

/** Suivi de réputation : le SDK télémétrie de SC n'expose pas ces données, l'app les
 *  tient donc à jour à la main (+X points après une mission) et calcule le niveau,
 *  la progression et les points restants. Factions et paliers sont éditables pour
 *  rester exact quel que soit le patch. */

export interface RepRank { name: string; points: number }
export interface RepFaction { id: string; name: string; points: number; ranks: RepRank[] }

export const REP_KEY = 'aterre_reputation_v1';

/** Paliers par défaut (éditables) — repris à la main après chaque gros patch si besoin. */
const defaultRanks = (): RepRank[] => [
  { name: 'Novice', points: 0 },
  { name: 'Apprenti', points: 1_500 },
  { name: 'Confirmé', points: 4_000 },
  { name: 'Vétéran', points: 8_000 },
  { name: 'Expert', points: 15_000 },
  { name: 'Maître', points: 25_000 },
];

const mkFaction = (id: string, name: string, points = 0): RepFaction => ({ id, name, points, ranks: defaultRanks() });

export const defaultFactions = (): RepFaction[] => [
  mkFaction('bounty', 'Guilde des chasseurs'),
  mkFaction('covalex', 'Covalex'),
  mkFaction('pyro-headhunters', 'Headhunters (Pyro)'),
];

/* ------- Catalogue synchronisable (plugin WordPress « ATERRE Reputation ») -------
 * Les échelles et organisations officielles vivent sur le site (mise à jour sans
 * nouvelle version de l'app). En cas d'échec, on utilise les données embarquées. */
export const REP_CATALOG_KEY = 'aterre_rep_catalog_v1';
export interface RemoteCatalog {
  version: string;
  updated?: string;
  scales: typeof PRESET_SCALES;
  orgs: typeof ORGS;
}

export const getCatalog = (): RemoteCatalog => {
  const c = lsGet<RemoteCatalog | null>(REP_CATALOG_KEY, null);
  return c && Array.isArray(c.scales) && Array.isArray(c.orgs) && c.scales.length && c.orgs.length
    ? c
    : { version: 'embarqué', scales: PRESET_SCALES, orgs: ORGS };
};
export const setCatalog = (c: RemoteCatalog) => lsSet(REP_CATALOG_KEY, c);

/** Échelles de rangs officielles (données du jeu, v5.0 — recoupées sur citadelsc.com, sc-market.space et starcitizen.tools).
 *  Chaque faction utilise l'une de ces échelles ; les gains de mission vont de +50 à plusieurs milliers de rep. */
export const PRESET_SCALES: { key: string; label: string; ranks: RepRank[] }[] = [
  {
    key: 'security', label: '« Security » — Eckhart, InterSec, Crusader/Hurston Security, Northrock',
    ranks: [
      { name: 'Applicant', points: 0 },
      { name: 'Security Trainee', points: 1 },
      { name: 'Jr. Security Contractor', points: 5_000 },
      { name: 'Security Contractor', points: 30_000 },
      { name: 'Sr. Security Contractor', points: 120_000 },
      { name: 'Lead Security Contractor', points: 480_000 },
      { name: 'Elite Security Contractor', points: 1_600_000 },
    ],
  },
  {
    key: 'contractor', label: '« Contractor » — Covalex, Headhunters, FTL, Hockrow, Adagio, Rayari…',
    ranks: [
      { name: 'Applicant', points: 0 },
      { name: 'Jr. Contractor', points: 350 },
      { name: 'Contractor', points: 750 },
      { name: 'Sr. Contractor', points: 1_650 },
      { name: 'Veteran Contractor', points: 4_800 },
      { name: 'Head Contractor', points: 10_250 },
      { name: 'Elite Contractor', points: 21_150 },
    ],
  },
  {
    key: 'bounty', label: '« Bounty Hunters Guild » — chasse aux primes',
    ranks: [
      { name: 'Applicant', points: 0 },
      { name: 'Probationary Guild Member', points: 500 },
      { name: 'Junior Guild Member', points: 1_050 },
      { name: 'Guild Member', points: 2_100 },
      { name: 'Senior Guild Member', points: 17_200 },
      { name: 'Veteran Guild Member', points: 53_750 },
      { name: 'Guild Steward', points: 128_550 },
    ],
  },
  {
    key: 'hauling', label: '« Hauling » — Ling Family Hauling, Red Wind Linehaul, UDM',
    ranks: [
      { name: 'Trainee', points: 0 },
      { name: 'Rookie', points: 200 },
      { name: 'Junior', points: 500 },
      { name: 'Member', points: 950 },
      { name: 'Experienced', points: 2_650 },
      { name: 'Senior', points: 7_400 },
      { name: 'Master', points: 16_600 },
    ],
  },
  {
    key: 'guild', label: '« Guild » (5.0) — Mercenary Guild, Transport Guild, URW, Academy of Science',
    ranks: [
      { name: 'Applicant', points: 0 },
      { name: 'Jr. Contractor', points: 650 },
      { name: 'Contractor', points: 1_550 },
      { name: 'Sr. Contractor', points: 2_600 },
      { name: 'Veteran Contractor', points: 3_750 },
      { name: 'Head Contractor', points: 5_050 },
    ],
  },
];

/** Toutes les organisations connues (données 5.0 — sc-market.space, citadelsc.com) et l'échelle qu'elles utilisent. */
export const ORGS: { name: string; scale: string }[] = [
  // Sécurité privée (échelle « Security »)
  { name: 'Eckhart Security', scale: 'security' },
  { name: 'InterSec Defense Solutions', scale: 'security' },
  { name: 'Northrock Service Group', scale: 'security' },
  // Échelle « Contractor » (la plus répandue)
  { name: 'Adagio Holdings', scale: 'contractor' },
  { name: 'ArcCorp', scale: 'contractor' },
  { name: 'Bit Zeros', scale: 'contractor' },
  { name: 'Citizens For Prosperity', scale: 'contractor' },
  { name: 'Civilian Defense Force', scale: 'contractor' },
  { name: 'Clovus Darneely', scale: 'contractor' },
  { name: 'Cornerstone Developments', scale: 'contractor' },
  { name: 'Crusader Industries', scale: 'contractor' },
  { name: 'Covalex', scale: 'contractor' },
  { name: 'Dead Saints', scale: 'contractor' },
  { name: 'Foxwell Enforcement', scale: 'contractor' },
  { name: 'FTL Courier', scale: 'contractor' },
  { name: 'Headhunters', scale: 'contractor' },
  { name: 'Highpoint Wilderness Specialists', scale: 'contractor' },
  { name: 'Hockrow Agency', scale: 'contractor' },
  { name: 'Hurston Dynamics', scale: 'contractor' },
  { name: 'microTech', scale: 'contractor' },
  { name: 'Rayari Incorporated', scale: 'contractor' },
  { name: 'Recco Battaglia', scale: 'contractor' },
  { name: 'Ruto', scale: 'contractor' },
  { name: 'Shubin Interstellar', scale: 'contractor' },
  { name: 'Tar Pits', scale: 'contractor' },
  { name: 'Tecia “Twitch” Pacheco', scale: 'contractor' },
  { name: 'United Wayfarers Club', scale: 'contractor' },
  { name: 'Vaughn', scale: 'contractor' },
  { name: 'Wallace Klim', scale: 'contractor' },
  { name: 'XenoThreat', scale: 'contractor' },
  // Transport / livraison (échelle « Hauling »)
  { name: 'Ling Family Hauling', scale: 'hauling' },
  { name: 'Red Wind Linehaul', scale: 'hauling' },
  { name: 'Unified Distribution Management', scale: 'hauling' },
  // Guildes 5.0 (échelle « Guild »)
  { name: 'Academy of Science', scale: 'guild' },
  { name: 'Interstellar Transport Guild', scale: 'guild' },
  { name: 'Mercenary Guild', scale: 'guild' },
  { name: 'United Resource Workers', scale: 'guild' },
  // Chasse aux primes
  { name: 'Bounty Hunters Guild', scale: 'bounty' },
  // Autres
  { name: 'Wikelo Emporium', scale: 'contractor' },
];

export const scaleOf = (org: string): RepRank[] | null => {
  const cat = getCatalog();
  const o = cat.orgs.find((x) => x.name.toLowerCase() === org.toLowerCase());
  return o ? (cat.scales.find((p) => p.key === o.scale)?.ranks.map((r) => ({ ...r })) ?? null) : null;
};

/** Libellé de l'échelle utilisée par une organisation (pour regrouper le menu déroulant). */
export const scaleMetaOf = (org: string): string | null => {
  const cat = getCatalog();
  const o = cat.orgs.find((x) => x.name.toLowerCase() === org.toLowerCase());
  return o ? (cat.scales.find((p) => p.key === o.scale)?.label ?? null) : null;
};

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '') || 'f';

/** Grille française d'origine (avant l'arrivée des grilles officielles) : sert à la migration automatique. */
const isLegacyDefault = (ranks: RepRank[]): boolean => {
  const legacy = defaultRanks();
  return ranks.length === legacy.length && ranks.every((r, k) => r.name === legacy[k].name && r.points === legacy[k].points);
};

/** Liste complète : toutes les organisations du catalogue apparaissent, même sans rep renseignée,
 *  fusionnées avec les données personnelles (points, grilles personnalisées) déjà enregistrées. */
export const loadRep = (): RepFaction[] => {
  const saved = lsGet<RepFaction[]>(REP_KEY, []);
  const list = Array.isArray(saved) ? saved.filter((f) => f && f.id && Array.isArray(f.ranks) && f.ranks.length) : [];
  const cat = getCatalog();
  let changed = false;
  for (const o of cat.orgs) {
    const existing = list.find((f) => f.name.toLowerCase() === o.name.toLowerCase());
    if (!existing) {
      const ranks = cat.scales.find((p) => p.key === o.scale)?.ranks.map((r) => ({ ...r })) ?? [];
      if (ranks.length) { list.push({ id: `org-${slug(o.name)}`, name: o.name, points: 0, ranks }); changed = true; }
    } else if (isLegacyDefault(existing.ranks)) {
      // ancienne grille française par défaut : bascule automatique sur la grille officielle (points conservés)
      const official = cat.scales.find((p) => p.key === o.scale)?.ranks.map((r) => ({ ...r }));
      if (official?.length) { existing.ranks = official; changed = true; }
    }
  }
  if (changed) lsSet(REP_KEY, list);
  return list;
};

/** Vrai si l'organisation fait partie du catalogue officiel (non supprimable, se resynchronise du site). */
export const isCatalogOrg = (f: RepFaction): boolean => getCatalog().orgs.some((o) => o.name.toLowerCase() === f.name.toLowerCase());
export const saveRep = (list: RepFaction[]) => lsSet(REP_KEY, list);

export const repFaction = (id?: string): RepFaction | undefined =>
  loadRep().find((f) => f.id === id) ?? loadRep()[0];

export interface RepState {
  faction: RepFaction;
  rank: RepRank;
  rankIndex: number;
  rankCount: number;
  next: RepRank | null;
  /** Points restants pour atteindre le rang suivant. */
  remaining: number;
  /** Progression dans le rang courant (0-1). */
  frac: number;
  maxed: boolean;
}

export function repState(id?: string): RepState | null {
  const f = repFaction(id);
  if (!f || f.ranks.length === 0) return null;
  const ranks = [...f.ranks].sort((a, b) => a.points - b.points);
  let idx = 0;
  for (let k = 0; k < ranks.length; k++) if (f.points >= ranks[k].points) idx = k;
  const rank = ranks[idx];
  const next = ranks[idx + 1] ?? null;
  const span = next ? next.points - rank.points : 0;
  return {
    faction: f,
    rank,
    rankIndex: idx,
    rankCount: ranks.length,
    next,
    remaining: next ? Math.max(0, next.points - f.points) : 0,
    frac: next && span > 0 ? Math.min(1, Math.max(0, (f.points - rank.points) / span)) : 1,
    maxed: !next,
  };
}

export const addRepPoints = (id: string, delta: number) => {
  const list = loadRep();
  const f = list.find((x) => x.id === id);
  if (!f) return;
  f.points = Math.max(0, f.points + delta);
  saveRep(list);
};

/** Le jeu n'affiche pas de points : on cale le total sur le rang tenu en jeu. */
export const setRepRank = (id: string, rankPoints: number) => {
  const list = loadRep();
  const f = list.find((x) => x.id === id);
  if (!f) return;
  f.points = Math.max(0, rankPoints);
  saveRep(list);
};

/** Affinage avec la barre de progression du rang visible en jeu (0-100 %). */
export const setRepProgress = (id: string, pct: number) => {
  const list = loadRep();
  const f = list.find((x) => x.id === id);
  if (!f) return;
  const ranks = [...f.ranks].sort((a, b) => a.points - b.points);
  let idx = 0;
  for (let k = 0; k < ranks.length; k++) if (f.points >= ranks[k].points) idx = k;
  const cur = ranks[idx];
  const next = ranks[idx + 1] ?? null;
  const span = next ? next.points - cur.points : 0;
  f.points = Math.max(0, Math.round(cur.points + Math.min(1, Math.max(0, pct / 100)) * span));
  saveRep(list);
};
