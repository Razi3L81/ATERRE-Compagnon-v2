import { Api } from './api';
import { authHeader, getUser } from './auth';
import { loadRoute, loadRuns, runsStats } from './route';
import { lsGet, lsSet } from './util';

/* Second écran (téléphone) : l'app pousse la route en cours + My Runs vers le site
   (plugin ATERRE – Second Écran). Le téléphone lit une page du site, rafraîchie toutes les 10 s. */

const ENABLED_KEY = 'aterre_2nd_enabled';
export const secondScreenEnabled = (): boolean => lsGet<boolean>(ENABLED_KEY, false);
export function setSecondScreenEnabled(v: boolean) {
  lsSet(ENABLED_KEY, v);
  restart();
}

let handle: number | undefined;
let lastPayload = '';
let nudgeTimer: number | undefined;

/** Lien personnel du membre (à ouvrir sur son téléphone). */
export async function secondScreenLink(): Promise<{ token: string; url: string }> {
  const auth = await authHeader();
  if (!auth) throw new Error('connecte d’abord ton compte ATERRE (identifiant + mot de passe d’application)');
  return Api.secondScreenLink(auth);
}

async function pushOnce(force = false) {
  if (!secondScreenEnabled() || !getUser()) return;
  const route = loadRoute();
  const runs = loadRuns();
  if (!route && !runs.length) return;
  const st = runsStats();
  const payload = {
    member: getUser(),
    route: route ? {
      commodity: route.commodity, profit: route.profit, roi: route.roi,
      idx: route.idx, arrived: route.arrived, done: route.done,
      stops: route.stops.map((s) => ({ name: s.name, alt: s.alt, actions: s.actions })),
    } : null,
    runs: { today: st.today, week: st.week, count: st.count },
  };
  const p = JSON.stringify(payload);
  if (!force && p === lastPayload) return; // rien de neuf depuis le dernier push
  lastPayload = p;
  const auth = await authHeader();
  if (!auth) return;
  try {
    await Api.secondScreenPush(payload, auth);
  } catch {
    lastPayload = ''; // on réessaiera au prochain tick
  }
}

/** Réactif : la route vient de changer → push immédiat (anti-rebond de 1,5 s). */
function nudge() {
  if (nudgeTimer) return;
  nudgeTimer = window.setTimeout(() => { nudgeTimer = undefined; void pushOnce(); }, 1500);
}

function restart() {
  if (handle) { window.clearInterval(handle); handle = undefined; }
  window.removeEventListener('aterre-route-changed', nudge);
  lastPayload = '';
  if (secondScreenEnabled() && getUser()) {
    void pushOnce(true);
    handle = window.setInterval(() => void pushOnce(), 10_000);
    window.addEventListener('aterre-route-changed', nudge);
  }
}

/** Appelé au démarrage de la fenêtre principale. */
export function startSecondScreen() {
  restart();
}
