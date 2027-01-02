/* Journal de bord — types, fusion des sessions et textes partageables.
   Le backend (logbook.rs) transcrit les règles de parsing de Citizen Telemetry et
   renvoie une entrée par exécution du jeu ; ici on fusionne les exécutions
   rapprochées (crash + relance ≤ 10 min = une session), on calcule les totaux et
   on prépare la copie Discord. Transcription fidèle de web/src/logbook.ts de CT. */

/** Une exécution du jeu telle que renvoyée par `sc_logbook`. */
export interface RunEntry {
  start: string;
  end: string;
  branch: string;
  version: string;
  closed: boolean;
  quit: string;
  universe: string;
  visits: string[];
  ships: string[];
  lost: { ship: string; reason: string; at: string; killer?: string }[];
  quantum: number;
  purchases: { item: string; shop: string; price: number; qty: number; at: string }[];
  sales: { item: string; shop: string; amount: number; qty: number; at: string }[];
  /** Destructions avec un tueur identifié (IA ou joueur). */
  kills: { ship: string; killer: string; killerGeid: string; victimOwner: string; at: string }[];
  missions: Mission[];
  blueprints: { name: string; at: string }[];
  geid: string;
  character: string;
}

export interface Mission {
  title: string | null;
  contract: string | null;
  generator: string | null;
  type: string | null;
  organization: string | null;
  world: string | null;
  /** active, completed, failed, abandoned, ended, interrupted */
  state: string;
  acceptedAt: string | null;
  endedAt: string | null;
  accepted: boolean;
  announced: boolean;
  ending: { type: string; reason: string } | null;
}

export interface LogbookSession {
  start: string;
  end: string;
  branch: string;
  version: string;
  closed: boolean;
  quit: string;
  universe: string;
  visits: string[];
  ships: string[];
  lost: RunEntry['lost'];
  quantum: number;
  purchases: RunEntry['purchases'];
  sales: RunEntry['sales'];
  kills: RunEntry['kills'];
  missions: Mission[];
  blueprints: RunEntry['blueprints'];
  /** Une exécution du jeu s'est terminée proprement. */
  restarts: number;
  /** Le nom du personnage, quand le log le dit (pour rattacher les kills PvP). */
  character: string;
  /** Le geid du personnage (id de compte en jeu). */
  geid: string;
}

/** Deux exécutions à moins de 10 min d'écart sont la même session (crash + relance). */
const RESTART_GAP_MS = 10 * 60_000;

function ts(t: string): number {
  return Date.parse(t.endsWith('Z') ? t : `${t}Z`);
}

/** Fusionne les exécutions rapprochées d'une même branche en sessions.
   Un horodatage illisible ne fusionne JAMAIS (sinon tout s'effondre en une seule session). */
export function joinRestarts(entries: RunEntry[]): LogbookSession[] {
  const runs = entries
    .filter((e) => e.start)
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  const sessions: LogbookSession[] = [];
  for (const run of runs) {
    const last = sessions[sessions.length - 1];
    const start = ts(run.start);
    const prevEnd = last ? ts(last.end) : NaN;
    const gap = last ? start - prevEnd : Infinity;
    if (last && Number.isFinite(start) && Number.isFinite(prevEnd) && run.branch === last.branch && gap >= 0 && gap <= RESTART_GAP_MS) {
      last.end = run.end > last.end ? run.end : last.end;
      last.closed = last.closed || run.closed;
      last.quit = run.quit || last.quit;
      last.universe = last.universe || run.universe;
      last.restarts++;
      for (const ship of run.ships) if (!last.ships.includes(ship)) last.ships.push(ship);
      for (const v of run.visits) if (last.visits[last.visits.length - 1] !== v) last.visits.push(v);
      last.lost.push(...run.lost);
      last.purchases.push(...run.purchases);
      last.sales.push(...run.sales);
      last.kills.push(...run.kills);
      last.missions = joinMissions(last.missions, run.missions);
      last.blueprints.push(...run.blueprints);
      last.quantum += run.quantum;
    } else {
      sessions.push({ ...run, restarts: 1, character: run.character, geid: run.geid });
    }
  }
  return sessions;
}

/** Les missions finies pendant la relance s'ajoutent ; une mission « interrupted »
   puis rejouée et terminée ne compte qu'une fois (la fin connue gagne). */
function joinMissions(known: Mission[], added: Mission[]): Mission[] {
  const out = [...known];
  for (const mission of added) {
    const twin = out.findIndex(
      (m) => m.title && m.title === mission.title && (m.state === 'interrupted' || mission.state === 'interrupted') && m.state !== mission.state,
    );
    if (twin >= 0) {
      // La version non interrompue (fin connue) remplace l'interruption.
      if (mission.state !== 'interrupted') out[twin] = mission;
    } else {
      out.push(mission);
    }
  }
  return out;
}

export interface LogbookTotals {
  sessions: number;
  hours: number;
  missionsDone: number;
  missionsFailed: number;
  missionsAbandoned: number;
  blueprints: number;
  quantum: number;
  shipsLost: number;
  spent: number;
  sold: number;
  kills: number;
  deaths: number;
  mostFlown: string | null;
}

export function logbookTotals(sessions: LogbookSession[]): LogbookTotals {
  const totals: LogbookTotals = {
    sessions: sessions.length, hours: 0, missionsDone: 0, missionsFailed: 0, missionsAbandoned: 0,
    blueprints: 0, quantum: 0, shipsLost: 0, spent: 0, sold: 0, kills: 0, deaths: 0, mostFlown: null,
  };
  const flown = new Map<string, number>();
  for (const s of sessions) {
    const dur = ts(s.end) - ts(s.start);
    if (Number.isFinite(dur)) totals.hours += Math.max(0, dur) / 3_600_000;
    for (const m of s.missions) {
      if (m.state === 'completed') totals.missionsDone++;
      else if (m.state === 'failed') totals.missionsFailed++;
      else if (m.state === 'abandoned') totals.missionsAbandoned++;
    }
    totals.blueprints += s.blueprints.length;
    totals.quantum += s.quantum;
    totals.shipsLost += s.lost.length;
    totals.spent += s.purchases.reduce((sum, p) => sum + p.price * p.qty, 0);
    totals.sold += s.sales.reduce((sum, v) => sum + v.amount, 0);
    for (const ship of s.ships) flown.set(ship, (flown.get(ship) ?? 0) + 1);
  }
  // Kills PvP : une entrée de combat par session (le joueur est identifié par son nom).
  for (const s of sessions) {
    for (const k of s.kills) {
      const notre_tueur = k.killerGeid === s.geid || (s.character && k.killer === s.character);
      if (notre_tueur) totals.kills++;
    }
    totals.deaths += s.lost.length;
  }
  let best = 0;
  for (const [ship, n] of flown) {
    if (n > best) {
      best = n;
      totals.mostFlown = ship;
    }
  }
  totals.hours = Math.round(totals.hours * 10) / 10;
  return totals;
}

/** Sessions groupées par mois, de la plus récente à la plus ancienne. */
export function monthGroups(sessions: LogbookSession[]): { key: string; label: string; sessions: LogbookSession[] }[] {
  const groups = new Map<string, LogbookSession[]>();
  for (const s of sessions) {
    const key = s.start.slice(0, 7); // YYYY-MM
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }
  const labels = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  return [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([key, list]) => ({
      key,
      label: `${labels[Number(key.slice(5, 7)) - 1] ?? key} ${key.slice(0, 4)}`,
      sessions: list.sort((a, b) => (a.start < b.start ? 1 : -1)),
    }));
}

// --- formats ---------------------------------------------------------------------

export function durationText(start: string, end: string): string {
  const ms = Math.max(0, ts(end) - ts(start));
  if (!Number.isFinite(ms)) return '—';
  const total = Math.round(ms / 60_000);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d} j ${h % 24} h ${String(m).padStart(2, '0')}`;
  }
  return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
}

export function amountText(a: number): string {
  if (!a) return '0';
  if (a >= 1_000_000) return `${(a / 1_000_000).toFixed(1).replace('.0', '')} M`;
  if (a >= 10_000) return `${(a / 1000).toFixed(1).replace('.0', '')} k`;
  return a.toLocaleString('fr-FR');
}

/** 'ANVL_Gladiator' → 'Gladiator' : le constructeur n'a pas besoin d'être là. */
export function shipName(ship: string): string {
  const parts = ship.split('_');
  return parts.length > 1 ? parts.slice(1).join(' ') : ship;
}

export function placeName(shop: string): string {
  // '(H Pharmacy Levski)' → 'H Pharmacy Levski', 'SCShop_xxx' → lisible.
  let name = shop.trim().replace(/^\(+/, '').replace(/\)+$/, '').trim();
  if (/^SCShop_/i.test(name)) name = name.slice(7).replace(/[_]+/g, ' ').trim();
  return name;
}

const MISSION_MARKS: Record<string, string> = {
  completed: '✅', failed: '❌', abandoned: '🚫', interrupted: '⏸️', ended: '▪️', active: '▶️',
};

export function missionMark(m: Mission): string {
  return MISSION_MARKS[m.state] ?? '▪️';
}

// --- copie Discord -----------------------------------------------------------------

const DISCORD_LIMIT = 2000;

/** Une session mérite d'être racontée si elle a duré ≥ 10 min. */
export function worthTelling(s: LogbookSession): boolean {
  const dur = ts(s.end) - ts(s.start);
  return Number.isFinite(dur) && dur >= RESTART_GAP_MS;
}

export function sessionDate(s: LogbookSession): string {
  const t = ts(s.start);
  const d = new Date(Number.isFinite(t) ? t : 0);
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** Le texte Discord d'une session, à la Citizen Telemetry. */
export function sessionText(s: LogbookSession): string {
  const lines: string[] = [];
  lines.push(`**${sessionDate(s)}** — ${durationText(s.start, s.end)}`);
  if (s.branch) lines.push(`_${s.branch}${s.version ? ` ${s.version}` : ''}${s.restarts > 1 ? ` · ${s.restarts} lancements` : ''}_`);
  if (s.ships.length) lines.push(`🚀 Vaisseaux : ${s.ships.map(shipName).join(', ')}`);
  if (s.quantum) lines.push(`🌌 ${s.quantum} saut${s.quantum > 1 ? 's' : ''} quantum`);

  const done = s.missions.filter((m) => m.state === 'completed');
  const failed = s.missions.filter((m) => m.state === 'failed' || m.state === 'abandoned');
  const other = s.missions.filter((m) => m.state === 'interrupted' || m.state === 'ended');
  for (const [list, mark] of [[done, '✅'], [failed, null], [other, null]] as [Mission[], string | null][]) {
    for (const m of list) {
      const mark2 = mark ?? missionMark(m);
      const where = m.world ? ` (${m.world})` : '';
      lines.push(`${mark2} ${m.title ?? m.contract ?? 'Mission'}${where}`);
    }
  }
  if (s.blueprints.length) lines.push(`📐 Blueprints : ${s.blueprints.map((b) => b.name).join(', ')}`);
  const names = new Set([s.character].filter(Boolean) as string[]);
  for (const l of s.lost) {
    const par = l.killer ? ` par ${l.killer}` : '';
    lines.push(`💥 ${shipName(l.ship)} perdu (${(l.reason || '?').toLowerCase()})${par}`);
  }
  for (const k of s.kills) {
    const notre_tueur = k.killerGeid === s.geid || (s.character && names.has(k.killer));
    if (!notre_tueur) continue;
    const ia = !k.victimOwner || k.victimOwner === '0' ? ' (IA)' : '';
    lines.push(`⚔️ ${k.killer} a détruit ${shipName(k.ship)}${ia}`);
  }
  const spent = s.purchases.reduce((sum, p) => sum + p.price * p.qty, 0);
  const sold = s.sales.reduce((sum, v) => sum + v.amount, 0);
  if (spent) for (const p of s.purchases) lines.push(`🛒 ${p.qty} × ${p.item} — ${amountText(p.price)} aUEC · ${placeName(p.shop)}`);
  if (sold) for (const v of s.sales) lines.push(`💱 ${v.qty} × ${v.item} vendus — ${amountText(v.amount)} aUEC · ${placeName(v.shop)}`);
  if (!lines.length) return '';
  let text = lines.join('\n');
  if (text.length > DISCORD_LIMIT) text = `${text.slice(0, DISCORD_LIMIT - 1)}…`;
  return text;
}

/** Le même contenu en texte brut (sans mise en forme Discord). */
export function sessionPlainText(s: LogbookSession): string {
  return sessionText(s)
    .replace(/\*\*/g, '')
    .replace(/(^|\n)_(.+)_($|\n)/g, '$1$2$3');
}
