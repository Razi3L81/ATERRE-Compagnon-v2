/* Journal de bord — classement des lignes de game.log / user.log de Star Citizen.
   Le backend (logbook.rs) ne renvoie que la fin du fichier ; ici on découpe en
   sessions et on classe les lignes utiles par catégories (règles facilement
   ajustables : elles dépendent du format des logs CIG, qui change avec les builds). */

export type LogCat = 'session' | 'location' | 'combat' | 'mission' | 'transac' | 'tech';

export interface LogEvent {
  /** Horodatage tel qu'écrit dans le log (texte). */
  t: string;
  cat: LogCat;
  text: string;
  /** Index de session (0-based, croissant). */
  s: number;
}

export interface LogSession {
  start: string;
  end: string;
  events: LogEvent[];
}

export const CAT_LABELS: Record<LogCat, string> = {
  session: 'Sessions',
  location: 'Déplacements',
  combat: 'Combat & morts',
  mission: 'Missions',
  transac: 'Transactions',
  tech: 'Technique',
};

/* Horodatages : game.log → « <2026-01-01 09:42:12.3456> », user.log → « 2026-01-01 09:42:12.3456 Info … ».
   On tente les deux formats, et on garde la ligne même sans horodatage (rattachée à la précédente). */
const TS_GAME = /^<(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?)>\s*(.*)$/;
const TS_USER = /^(\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?)\s+(.*)$/;

/** Règles de classement, dans l'ordre de priorité. La première qui matche gagne. */
const RULES: [LogCat, RegExp][] = [
  ['session', /log (opened|closed)|initializing (engine|game)|creating session|shutdown|crash dump|aborting/i],
  ['combat', /actor death|player.?death|killed by|was destroyed|eject(ed|ion)|destroying (ship|vehicle)/i],
  ['mission', /\[mission|mission[ _-]?(started|completed|failed|abandon)|contract (accepted|completed|failed)/i],
  ['transac', /purchase|transaction|kiosk|checkout|refinery|insurance claim|vehicle.?purchase|ship.?purchase/i],
  ['location', /loadlevel|loading level|spawn point|entering the (shard|server)|shard (id|switch)|travel (to|completed)|arriv(e|ing) at/i],
  ['tech', /\[error\]|fatal|exception|assert/i],
];

/** Détection du début d'une nouvelle session (marqueurs « boot »). */
function isSessionStart(text: string): boolean {
  return /log opened|initializing (engine|game)|creating session|star citizen (build|version)/i.test(text);
}

function classify(text: string): LogCat | null {
  for (const [cat, re] of RULES) if (re.test(text)) return cat;
  return null;
}

/** Découpe un contenu de log en événements classés + sessions. */
export function parseLog(data: string): { events: LogEvent[]; sessions: LogSession[] } {
  const events: LogEvent[] = [];
  let session = -1;
  let lastT = '';
  for (const raw of data.split(/\r?\n/)) {
    if (!raw) continue;
    let t = lastT;
    let text = raw.trim();
    const m = TS_GAME.exec(text) ?? TS_USER.exec(text);
    if (m) {
      t = m[1];
      text = m[2].trim();
    }
    lastT = t || lastT;
    if (!text) continue;
    if (isSessionStart(text)) {
      session++;
      events.push({ t, cat: 'session', text, s: session });
      continue;
    }
    const cat = classify(text);
    if (!cat || session < 0) {
      // Ligne hors session connue (début de tail au milieu d'une session) : on la met en session 0.
      if (cat) events.push({ t, cat, text, s: Math.max(0, session) });
      continue;
    }
    events.push({ t, cat, text, s: session });
  }
  const sessions: LogSession[] = [];
  for (const e of events) {
    while (sessions.length <= e.s) sessions.push({ start: e.t, end: e.t, events: [] });
    const sess = sessions[e.s];
    sess.events.push(e);
    if (e.t) {
      if (!sess.start) sess.start = e.t;
      sess.end = e.t;
    }
  }
  return { events, sessions };
}

/** Durée « hh:mm » entre deux horodatages du même jour (les logs SC écrivent date + heure). */
export function sessionDuration(start: string, end: string): string {
  const parse = (t: string) => {
    const m = /(\d{2}):(\d{2}):(\d{2})/.exec(t);
    return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
  };
  const a = parse(start), b = parse(end);
  if (a == null || b == null) return '—';
  let d = b - a;
  if (d < 0) d += 24 * 3600; // session à cheval sur minuit
  return `${String(Math.floor(d / 3600)).padStart(2, '0')}:${String(Math.floor((d % 3600) / 60)).padStart(2, '0')}`;
}

export function fmtBytes(n: number): string {
  if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' Go';
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' Mo';
  if (n >= 1024) return (n / 1024).toFixed(0) + ' Ko';
  return n + ' o';
}
