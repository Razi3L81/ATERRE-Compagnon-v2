import { fetch as tauriFetch } from '@tauri-apps/plugin-http';
import { API } from './config';
import { lsGet, lsSet } from './util';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

type Params = Record<string, string | number | undefined | null>;

async function request(path: string, init: { method?: string; params?: Params; headers?: Record<string, string>; body?: string } = {}) {
  const url = new URL(`${API}${path}`);
  for (const [k, v] of Object.entries(init.params ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }
  const res = await tauriFetch(url.toString(), {
    method: init.method ?? 'GET',
    headers: { Accept: 'application/json', ...(init.headers ?? {}) },
    body: init.body,
  });
  return res;
}

export async function getJson<T>(path: string, params?: Params, headers?: Record<string, string>): Promise<T> {
  const res = await request(path, { params, headers });
  if (!res.ok) {
    let detail = '';
    try { const j = (await res.json()) as { message?: string }; if (j?.message) detail = ` — ${j.message}`; } catch { /* pas de JSON */ }
    throw new ApiError(`Erreur ${res.status} sur ${path}${detail}`, res.status);
  }
  return (await res.json()) as T;
}

export async function sendJson<T>(path: string, body: unknown, headers: Record<string, string>): Promise<T> {
  const res = await request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(`Erreur ${res.status} sur ${path}`, res.status);
  return (await res.json()) as T;
}

export async function deleteJson<T>(path: string, headers?: Record<string, string>): Promise<T> {
  const res = await request(path, { method: 'DELETE', headers });
  if (!res.ok) throw new ApiError(`Erreur ${res.status} sur ${path}`, res.status);
  return (await res.json()) as T;
}

/** Réseau d'abord ; en cas d'échec, dernière copie locale (mode hors-ligne). */
export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<{ data: T; stale: boolean }> {
  const k = `aterre_cache_${key}`;
  const entry = lsGet<{ t: number; d: T } | null>(k, null);
  if (entry && Date.now() - entry.t < ttlMs) return { data: entry.d, stale: false };
  try {
    const d = await loader();
    lsSet(k, { t: Date.now(), d });
    return { data: d, stale: false };
  } catch (e) {
    if (entry) return { data: entry.d, stale: true };
    throw e;
  }
}

/* ======================= Types des API ATERRE ======================= */

export interface ItemSummary {
  name: string;
  category: string;
  sub_type: string;
  size: string;
  item_class: string;
  grade: string;
  rarity: string;
  manufacturer: string;
  image_url: string;
  groups: SpawnGroup[];
  location_count: number;
  shops: Shop[];
  shop_count: number;
}
export interface Container { name: string; chance: string }
export interface SpawnGroup {
  location: string;
  planet: string;
  system: string;
  path: string;
  respawn: string;
  best: number;
  containers: Container[];
}
export interface Shop { place?: string; terminal?: string; name?: string; price?: number | string; source?: string; item?: string }
export interface ItemRecord {
  category?: string; sub_type?: string; size?: string; item_class?: string; grade?: string;
  class_name?: string; classification?: string; specs?: unknown; manufacturer?: string;
  rarity?: string; image_url?: string; notes?: string; patch?: string;
}
export interface ItemDetail {
  name: string;
  record: ItemRecord;
  locations: SpawnGroup[];
  rows: number;
  patch: string;
  shops: Shop[];
  loot_url: string;
  style_url: string;
}
export interface ItemsPage { items: ItemSummary[]; page: number; per_page: number; total: number; has_more: boolean }

export interface TreeLocation { name: string; alias: string; items: number }
export interface TreeMoon { name: string; alias: string; kind: string; items: number; scope: string[]; locations: TreeLocation[] }
export interface TreeGroup { name: string; alias: string; kind: string; items: number; scope: string[]; locations: TreeLocation[]; moons: TreeMoon[] }
export interface TreeSystem { name: string; alias: string; items: number; groups: TreeGroup[] }
export interface LootTree { systems: TreeSystem[]; total: number }

export interface PlaceItem { name: string; category: string; rarity: string; image_url: string; best: number; containers: Container[]; where: string[] }
export interface PlaceResult {
  title: string; system: string; scope_kind: string;
  info: { type?: string; parent?: string; system?: string; description?: string; web_url?: string };
  items: PlaceItem[]; locations: { name: string; items: number }[]; total: number; shops: Shop[]; loot_url: string;
}

export interface LootMeta {
  categories: string[];
  stats: { fiches: number; lieux: number; spawns: number };
  locations: { name: string; type: string; system: string; parent: string }[];
}

export interface WikeloContract {
  id: number; reward: string; cat: string; contract: string; ingredients: { q: number; n: string }[];
  emporium: string; patch: string; note: string; status: string; rank: string; source: string; image: string;
}
export interface LoanersData { rows: { ship: string; loaners: string[] }[]; updated: string; issues: string[]; url: string; source?: string; fetched?: number }
/** Fiche normalisée par le plugin ATERRE – Loaners RSI (source : api.star-citizen.wiki). */
export interface LnShip {
  id: string; slug: string; name: string; mf: { code: string; name: string };
  cat: 'ship' | 'ground' | 'suit' | 'gravlev' | string; size_class: number | null; size: string;
  career: string; role: string; foci: string[]; status: string; type: string; desc: string;
  crew: { min: number | null; max: number | null }; dim: { l: number | null; w: number | null; h: number | null };
  mass: number | null; cargo: number | null;
  speed: { scm: number | null; max: number | null; boost_f: number | null; z2scm: number | null };
  agi: { pitch: number | null; yaw: number | null; roll: number | null };
  health: number | null; shield: { hp: number | null; regen: number | null; face: string };
  qd: { speed: number | null; range: number | null; fuel: number | null; spool: number | null };
  fuel: { cap: number | null; intake: number | null };
  wpn: { pilot: number | null; turret: number | null; dps: number | null; alpha: number | null;
         list: { n: string; dps: number | null; sus: number | null; alpha: number | null }[];
         missiles: { n: string; count: number; dmg: number | null }[] };
  drive: { kph: number | null; rev: number | null; tracked: boolean; wheels: number | null };
  armor: Record<string, unknown>; sig: { ir: number | null; em: number | null; cs: number | null };
  ins: { claim: number | null; exp: number | null; cost: number | null };
  pledge: { msrp: number | null; warbond: number | null; url: string; skus: { title: string; price: number | null; disc: number | null; warbond: boolean; package: boolean; avail: boolean }[] };
  buy: { t: string; loc: string; price: number }[]; rent: { t: string; loc: string; price: number }[];
  loaners: { n: string; slug: string; ver: string }[];
  comps: { type: string; name: string; size: string; qty: number; mounts: number; mf: string }[];
  tags: string[]; img: { thumb: string; orig: string }; web: string;
}
export interface LnShipsData { ships: LnShip[]; updated: number }
export interface LnDetail {
  loadout: { type: string; label: string; name: string; size: number | null; grade: string; mf: string; port: string }[];
  paints: { name: string; status: 'game' | 'pledge' | 'none' | string; shops: { t: string; loc: string; price: number }[]; forced?: string | null }[];
  errors: string[];
}
export interface ShipsData {
  shops: Record<string, { n: string; p: string; d: number }>;
  ships: { m: string; mf: string; n: string; p: number; s: string[]; sp: boolean }[];
  updated: number; stale: boolean;
}
export interface AppConfig { referral: string[]; hangar: { epoch: number | null; cycle: number; cal_at: number | null; patch: string } }

export interface AppModule { id: string; label?: string; type: 'native' | 'frame' | 'link' | 'separator' | 'heading'; url?: string; order?: number }
export interface GalleryItem { id: number; title: string; kind: 'hud' | 'theme'; author: string; updated: string; hud: import('./hud2/model').Hud2 }
export interface GalleryData { items: GalleryItem[]; updated?: string }
export interface SharedTimer { id: string; type: 'vault' | 'event'; label: string; ends_at: number; created: number; author: string }
export interface SharedTimersData { timers: SharedTimer[]; server_time: number }
export interface SecondScreenLink { token: string; url: string }
export interface VoicePackMeta { id: string; name: string; voice: string; count: number; at: string; size: number }
export interface VoicePackJson { app: string; name: string; voice: string; at: string; lines: Record<string, string> }
export interface RepOrgsPayload { version: string; updated?: string; scales: { key: string; label: string; ranks: { name: string; points: number }[] }[]; orgs: { name: string; scale: string }[] }
export interface TradeLeg { from: string; to: string; commodity: string; buy: number; sell: number; qty: number }
export interface TradeRoute {
  commodity: string; commodity_id: number; buy_term: string; buy_loc: string; sell_term: string; sell_loc: string; system: string;
  buy_price: number; sell_price: number; margin_scu: number; qty: number; cost: number; profit: number; roi: number;
  age_h: number; stale: boolean; stock: number; legal: boolean; hops: number; legs: TradeLeg[];
}
export interface TradeMeta { systems: string[]; commodities: { id: number; name: string; legal: boolean }[]; vehicles: { id: number; name: string; scu: number }[]; fetched_at: string }

export const Api = {
  modules: () => cached<{ modules: AppModule[] }>('modules', 60_000, () => getJson('/aterre/v1/app-modules')),
  gallery: () => cached<GalleryData>('gallery', 10 * 60_000, () => getJson('/aterre-gallery/v1/items')),
  voicePacks: () => getJson<VoicePackMeta[]>('/aterre-voices/v1/packs'),
  voicePack: (id: string) => getJson<VoicePackJson>(`/aterre-voices/v1/packs/${encodeURIComponent(id)}`),
  sharedTimers: () => getJson<SharedTimersData>('/aterre-timers/v1/timers'),
  publishSharedTimer: (b: { type: string; label: string; ends_at: number }, headers: Record<string, string>) =>
    sendJson<{ published: boolean; timer: SharedTimer }>('/aterre-timers/v1/timers', b, headers),
  removeSharedTimer: (id: string, headers: Record<string, string>) =>
    deleteJson<{ deleted: boolean }>(`/aterre-timers/v1/timers/${encodeURIComponent(id)}`, headers),
  secondScreenLink: (headers: Record<string, string>) => getJson<SecondScreenLink>('/aterre-2nd/v1/link', undefined, headers),
  secondScreenPush: (snap: unknown, headers: Record<string, string>) => sendJson<{ ok: boolean }>('/aterre-2nd/v1/push', snap, headers),
  repOrgs: () => cached<RepOrgsPayload>('rep_orgs', 3600_000, () => getJson<RepOrgsPayload>('/aterre-rep/v1/orgs')),
  tradeMeta: () => cached<TradeMeta>('trade_meta', 3600_000, () => getJson<TradeMeta>('/aterre/v1/trade/meta')),
  tradeSearch: (p: Record<string, string | number | undefined>) => getJson<{ routes: TradeRoute[]; fetched_at: string; count: number }>('/aterre/v1/trade/search', p),
  items: (page: number, q: string, category: string) => getJson<ItemsPage>('/atsc/v1/items', { page, per_page: 24, q, category }),
  item: (name: string) => getJson<ItemDetail>('/atsc/v1/item', { name }),
  tree: () => cached<LootTree>('loot_tree', 6 * 3600_000, () => getJson<LootTree>('/atsc/v1/loot-tree')),
  place: (p: { system?: string; planets?: string; location?: string; name?: string }) => getJson<PlaceResult>('/atsc/v1/place', p),
  lootMeta: () => cached<LootMeta>('loot_meta', 6 * 3600_000, () => getJson<LootMeta>('/aterre/v1/loot-meta')),
  wikelo: () => cached<{ contracts: WikeloContract[] }>('wikelo', 3600_000, () => getJson('/aterre/v2/wikelo')),
  loaners: () => cached<LoanersData>('loaners', 12 * 3600_000, () => getJson('/aterre-loaners/v1/loaners')),
  lnShips: () => cached<LnShipsData>('ln_ships', 12 * 3600_000, () => getJson('/aterre-loaners/v1/ships')),
  lnShip: (id: string) => getJson<LnDetail>('/aterre-loaners/v1/ships', { id }),
  ships: () => cached<ShipsData>('ships', 3600_000, () => getJson('/aterre/v1/ships')),
  appConfig: () => getJson<AppConfig>('/aterre/v1/app-config'),
};
