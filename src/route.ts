import type { TradeRoute } from './api';
import { lsGet, lsSet, norm } from './util';
import type { TelSnapshot } from './telemetry';

/* Suivi d'une route de trading : le HUD affiche la prochaine étape et avance quand le joueur arrive au point
   (lieu lu dans la télémétrie, locale uniquement) ou sur raccourci / clic. */

export interface Stop { name: string; alt: string[]; actions: string[] }
export interface RoutePlan {
  commodity: string; profit: number; roi: number; stops: Stop[];
  /** SCU achetés au premier arrêt (pour MY RUNS). */
  qty: number;
  idx: number;          // étape visée
  arrived: boolean;     // arrivé à l'étape visée
  done: boolean;
  doneAt?: number;
  startedAt: number;
}
const KEY = 'aterre_route_v1';

export const loadRoute = (): RoutePlan | null => lsGet<RoutePlan | null>(KEY, null);
export const saveRoute = (r: RoutePlan | null) => {
  if (r) lsSet(KEY, r); else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event('aterre-route-changed'));
};

/* ---------------------- Partage de route (code texte, sans serveur) ---------------------- */

export interface SharedRoute { app: string; v: number; commodity: string; profit: number; roi: number; qty: number; stops: Stop[] }

/** Code de partage collable dans Discord : « ATERRE-ROUTE:… » (~300-500 caractères). */
export function exportRouteCode(plan: RoutePlan): string {
  const shared: SharedRoute = {
    app: 'aterre-route', v: 1, commodity: plan.commodity, profit: plan.profit, roi: plan.roi, qty: plan.qty,
    stops: plan.stops.map((s) => ({ name: s.name, alt: s.alt.filter(Boolean), actions: s.actions })),
  };
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(shared)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return 'ATERRE-ROUTE:' + b64;
}

/** Vérifie et décode un code de partage. Lève une erreur lisible sinon. */
export function parseRouteCode(code: string): SharedRoute {
  const m = code.trim().match(/^ATERRE-ROUTE:(.+)$/s);
  if (!m) throw new Error('code invalide (il doit commencer par ATERRE-ROUTE:)');
  let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const j = JSON.parse(decodeURIComponent(escape(atob(b64)))) as SharedRoute;
  if (j.app !== 'aterre-route' || !Array.isArray(j.stops) || !j.stops.length) throw new Error('ce code n’est pas une route ATERRE');
  return j;
}

/** Plan suivi reconstruit depuis un code partagé (progression remise à zéro). */
export function planFromShared(s: SharedRoute): RoutePlan {
  return {
    commodity: s.commodity, profit: s.profit, roi: s.roi, qty: s.qty ?? 0,
    stops: s.stops.map((st) => ({ name: st.name, alt: (st.alt ?? []).filter(Boolean), actions: st.actions ?? [] })),
    idx: 0, arrived: false, done: false, startedAt: Date.now(),
  };
}

export function buildPlan(r: TradeRoute): RoutePlan {
  const legs = r.legs ?? [];
  const stops: Stop[] = [];
  legs.forEach((l, i) => {
    if (i === 0) stops.push({ name: l.from, alt: [r.buy_term, r.buy_loc].filter(Boolean), actions: [`Acheter ${l.qty}× ${l.commodity}`] });
    const actions = [`Vendre ${l.qty}× ${l.commodity}`];
    const next = legs[i + 1];
    if (next) actions.push(`Acheter ${next.qty}× ${next.commodity}`);
    const last = i === legs.length - 1;
    stops.push({ name: l.to, alt: last ? [r.sell_term, r.sell_loc].filter(Boolean) : [], actions });
  });
  return { commodity: r.commodity, profit: r.profit, roi: r.roi, qty: legs[0]?.qty ?? 0, stops, idx: 0, arrived: false, done: false, startedAt: Date.now() };
}

const GENERIC = new Set(['admin', 'office', 'terminal', 'trade', 'center', 'centre', 'commodity', 'shop', 'the', 'of', 'and', 'hub', 'depot']);
const tokens = (s: string) => norm(s).split(' ').filter(Boolean);

/** Vrai si le lieu courant du joueur correspond à l'étape (rapprochement souple des noms). */
export function matchesStop(location: string, stop: Stop): boolean {
  const here = new Set(tokens(location));
  if (!here.size) return false;
  return [stop.name, ...stop.alt].some((n) =>
    n.split(/[-–—,|/()]/).some((part) => {
      const t = tokens(part).filter((x) => !GENERIC.has(x));
      return t.length > 0 && t.every((x) => here.has(x));
    }),
  );
}

/** Étape suivante manuelle : arrivé → étape suivante ; sinon marque l'arrivée. */
export function nextStep(plan: RoutePlan): RoutePlan {
  const p = { ...plan };
  if (!p.arrived) { p.arrived = true; if (p.idx >= p.stops.length - 1) { p.done = true; p.doneAt = Date.now(); } }
  else if (p.idx < p.stops.length - 1) { p.idx += 1; p.arrived = false; }
  else { p.done = true; p.doneAt = Date.now(); }
  return p;
}

/** Appelé chaque seconde par le HUD : avance automatiquement selon la position (télémétrie). */
export function tickRoute(tel: TelSnapshot | null): RoutePlan | null {
  const plan = loadRoute();
  if (!plan) return null;
  if (plan.done) { if (Date.now() - (plan.doneAt ?? plan.startedAt) > 120_000) { saveRoute(null); return null; } return plan; }
  if (!tel || tel.status !== 'connected' || tel.game_state !== 'in_game') return plan;
  const loc = `${tel.fields.location_system ?? ''} ${tel.fields.location ?? ''}`.trim();
  const stop = plan.stops[plan.idx];
  const here = !!stop && matchesStop(loc, stop);
  let changed = false;
  const p: RoutePlan = { ...plan };
  if (!p.arrived && here) { p.arrived = true; changed = true; if (p.idx >= p.stops.length - 1) { p.done = true; p.doneAt = Date.now(); } }
  else if (p.arrived && !here && p.idx < p.stops.length - 1) { p.idx += 1; p.arrived = false; changed = true; } // il a quitté le point : étape suivante
  if (p.done && !plan.done) recordRun(p); // route terminée : un run pour l'historique
  if (changed) saveRoute(p);
  return changed ? p : plan;
}

/* ------------------------- MY RUNS : historique et profits ------------------------- */

export interface RunRecord { at: number; commodity: string; from: string; to: string; qty: number; profit: number; roi: number; ms: number }
const RUNS_KEY = 'aterre_runs_v1';

export const loadRuns = (): RunRecord[] => lsGet<RunRecord[]>(RUNS_KEY, []);
export const saveRuns = (r: RunRecord[]) => lsSet(RUNS_KEY, r);

function recordRun(p: RoutePlan): void {
  const r = loadRuns();
  const stops = p.stops;
  r.unshift({
    at: Date.now(),
    commodity: p.commodity,
    from: stops[0]?.name ?? '?',
    to: stops[stops.length - 1]?.name ?? '?',
    qty: p.qty,
    profit: Math.round(p.profit),
    roi: p.roi,
    ms: Date.now() - p.startedAt,
  });
  lsSet(RUNS_KEY, r.slice(0, 200));
}

/** Totaux MY RUNS : nombre de runs et profits cumulés (jour, semaine, tout temps). */
export function runsStats(): { count: number; profit: number; today: number; todayCount: number; week: number } {
  const runs = loadRuns();
  const now = Date.now();
  const dayStart = new Date().setHours(0, 0, 0, 0);
  const weekStart = dayStart - 6 * 86_400_000;
  let profit = 0, today = 0, todayCount = 0, week = 0;
  for (const r of runs) {
    profit += r.profit;
    if (r.at >= dayStart) { today += r.profit; todayCount++; }
    if (r.at >= weekStart) week += r.profit;
  }
  return { count: runs.length, profit, today, todayCount, week };
}
