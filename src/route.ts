import type { TradeRoute } from './api';
import { lsGet, lsSet, norm } from './util';
import type { TelSnapshot } from './telemetry';

/* Suivi d'une route de trading : le HUD affiche la prochaine étape et avance quand le joueur arrive au point
   (lieu lu dans la télémétrie, locale uniquement) ou sur raccourci / clic. */

export interface Stop { name: string; alt: string[]; actions: string[] }
export interface RoutePlan {
  commodity: string; profit: number; roi: number; stops: Stop[];
  idx: number;          // étape visée
  arrived: boolean;     // arrivé à l'étape visée
  done: boolean;
  doneAt?: number;
  startedAt: number;
}
const KEY = 'aterre_route_v1';

export const loadRoute = (): RoutePlan | null => lsGet<RoutePlan | null>(KEY, null);
export const saveRoute = (r: RoutePlan | null) => (r ? lsSet(KEY, r) : localStorage.removeItem(KEY));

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
  return { commodity: r.commodity, profit: r.profit, roi: r.roi, stops, idx: 0, arrived: false, done: false, startedAt: Date.now() };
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
  if (changed) saveRoute(p);
  return changed ? p : plan;
}
