import { invoke } from '@tauri-apps/api/core';
import { h } from '../util';
import { CAT_LABELS, LogCat, LogEvent, LogSession, fmtBytes, parseLog, sessionDuration } from '../logbook';

interface Install { channel: string; path: string }
interface LogInfo { kind: string; path: string; size: number; modified: number | null }

let installs: Install[] = [];
let channel: string | null = null; // path du canal choisi
let events: LogEvent[] = [];
let sessions: LogSession[] = [];
let curSession = -1; // -1 = toutes
let curCat: LogCat | 'all' = 'all';
let query = '';
let raw = false;

const infoEl = () => h('p', { class: 'small muted' });
const btn = (label: string, onclick: () => void, primary = false) =>
  h('button', { class: `btn small${primary ? ' primary' : ''}`, type: 'button', onclick }, label);

/** Charge les dernières lignes du log choisi et re-classe tout. */
async function load(tail: number, msg: HTMLElement, rerender: () => void) {
  const kinds = ['game', 'user'];
  events = [];
  sessions = [];
  for (const kind of kinds) {
    try {
      const r = await invoke<{ kind: string; data: string; size: number }>('sc_log_tail', { channelPath: channel, kind, tail });
      const parsed = parseLog(r.data);
      if (parsed.events.length) {
        // user.log démarre à sa propre session 0 : on décale après game.log
        const offset = events.filter((e) => e.cat === 'session').length ? Math.max(...events.map((e) => e.s)) + 1 : 0;
        for (const e of parsed.events) e.s += offset;
        events.push(...parsed.events);
      }
    } catch (e) {
      msg.textContent = kind === 'game' ? `game.log : ${e}` : msg.textContent;
    }
  }
  events.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  // recalcul des sessions après fusion + tri (les index se suivent normalement)
  const seen = new Set<number>();
  for (const e of events) seen.add(e.s);
  sessions = [];
  const reindexed = new Map<number, number>();
  for (const s of [...seen].sort((a, b) => a - b)) reindexed.set(s, sessions.length);
  for (const e of events) e.s = reindexed.get(e.s) ?? 0;
  for (const e of events) {
    while (sessions.length <= e.s) sessions.push({ start: e.t, end: e.t, events: [] });
    const sess = sessions[e.s];
    sess.events.push(e);
    if (e.t) { if (!sess.start) sess.start = e.t; sess.end = e.t; }
  }
  curSession = sessions.length ? sessions.length - 1 : -1;
  msg.textContent = events.length
    ? `${events.length} événements classés sur ${sessions.length} session(s).`
    : 'Aucun événement reconnu — regarde la vue brute et ajuste les filtres.';
  rerender();
}

function eventRow(e: LogEvent): HTMLElement {
  const catColor: Record<LogCat, string> = {
    session: '#8a97a6', location: '#6ea8dc', combat: '#ef4048',
    mission: '#fbbf24', transac: '#34d399', tech: '#c084fc',
  };
  return h('div', { class: 'lb-ev' },
    h('code', { class: 'lb-t' }, e.t.slice(11) || '—'),
    h('span', { class: 'lb-badge', style: `background:${catColor[e.cat]}22;color:${catColor[e.cat]}` }, CAT_LABELS[e.cat]),
    h('span', { class: 'lb-txt' }, e.text));
}

export async function renderLogbook(container: HTMLElement) {
  container.replaceChildren();
  const head = h('div', { class: 'toolbar' });
  const msg = infoEl();
  const body = h('div', { class: 'lb-body' });

  if (!installs.length) {
    try { installs = await invoke<Install[]>('game_installs'); } catch { installs = []; }
  }
  if (!channel && installs.length) channel = installs[0].path;

  const rerender = () => {
    body.replaceChildren();
    if (!events.length) { body.append(h('p', { class: 'muted' }, 'Charge un journal pour voir ton historique.')); return; }

    /* Filtres : session + catégorie + recherche */
    const counts = new Map<LogCat | 'all', number>();
    const inSession = (e: LogEvent) => curSession < 0 || e.s === curSession;
    for (const e of events) {
      if (!inSession(e)) continue;
      counts.set('all', (counts.get('all') ?? 0) + 1);
      counts.set(e.cat, (counts.get(e.cat) ?? 0) + 1);
    }
    const chips = h('div', { class: 'toolbar lb-chips' });
    const mkChip = (id: LogCat | 'all') => {
      const n = counts.get(id) ?? 0;
      const b = h('button', { class: `btn small${curCat === id ? ' primary' : ''}`, type: 'button' }, `${id === 'all' ? 'Tout' : CAT_LABELS[id]} (${n})`);
      b.addEventListener('click', () => { curCat = id; rerender(); });
      return b;
    };
    chips.append(mkChip('all'), ...(['session', 'location', 'combat', 'mission', 'transac', 'tech'] as LogCat[]).map(mkChip));

    const sel = h('select', { class: 'lb-sel' }) as HTMLSelectElement;
    sessions.forEach((s, i) => {
      sel.append(h('option', { value: String(i) }, i === -1 ? '' :
        `Session ${i + 1} — ${s.start.slice(0, 16)} (${sessionDuration(s.start, s.end)})`));
    });
    sel.value = String(curSession);
    sel.addEventListener('change', () => { curSession = Number(sel.value); rerender(); });
    const allSel = h('button', { class: `btn small${curSession < 0 ? ' primary' : ''}`, type: 'button' }, 'Toutes');
    allSel.addEventListener('click', () => { curSession = -1; rerender(); });

    const search = h('input', { type: 'search', placeholder: 'Rechercher dans le journal…', value: query }) as HTMLInputElement;
    search.addEventListener('input', () => { query = search.value; paintList(); });

    const rawBtn = btn(raw ? 'Vue classée' : 'Vue brute', () => { raw = !raw; rerender(); });

    body.append(h('div', { class: 'toolbar' }, sel, allSel, chips, search, rawBtn));
    const list = h('div', { class: 'lb-list' });
    body.append(list);
    paintList();

    function paintList() {
      list.replaceChildren();
      let shown = 0;
      const LIMIT = 800;
      if (raw) {
        for (const e of events) {
          if (!inSession(e)) continue;
          if (query && !e.text.toLowerCase().includes(query.toLowerCase())) continue;
          if (curCat !== 'all' && e.cat !== curCat) continue;
          list.append(eventRow(e));
          if (++shown >= LIMIT) break;
        }
      } else {
        for (let i = events.length - 1; i >= 0 && shown < LIMIT; i--) {
          const e = events[i];
          if (!inSession(e)) continue;
          if (curCat !== 'all' && e.cat !== curCat) continue;
          if (query && !e.text.toLowerCase().includes(query.toLowerCase())) continue;
          list.prepend(eventRow(e));
          shown++;
        }
      }
      if (!shown) list.append(h('p', { class: 'muted' }, 'Aucun événement pour ce filtre.'));
      else if (shown >= LIMIT) list.append(h('p', { class: 'small muted' }, `Affichage limité aux ${LIMIT} dernières lignes — affine les filtres ou utilise la recherche.`));
    }
  };

  /* Sélecteur de canal + chargement */
  if (!installs.length) {
    head.append(h('p', { class: 'muted' }, 'Aucun canal Star Citizen détecté. Configure le dossier du jeu dans « Traduction & Cache ».'));
    container.append(head, msg);
    return;
  }
  const chanSel = h('select', { class: 'lb-sel' }) as HTMLSelectElement;
  for (const i of installs) chanSel.append(h('option', { value: i.path }, `${i.channel} — ${i.path}`));
  if (channel) chanSel.value = channel;
  chanSel.addEventListener('change', () => { channel = chanSel.value; void load(8 * 1024 * 1024, msg, rerender); });

  const loadBtn = btn('Charger (dernier 8 Mo)', () => void load(8 * 1024 * 1024, msg, rerender), true);
  const loadBtnBig = btn('Charger 32 Mo', () => void load(32 * 1024 * 1024, msg, rerender));

  head.append(chanSel, loadBtn, loadBtnBig);
  container.append(
    h('h2', {}, 'Journal de bord'),
    h('p', { class: 'small muted' }, 'Lecture de game.log et user.log du canal choisi : sessions, déplacements, combat, missions, transactions — classement automatique, tout reste sur ton PC.'),
    head, msg, body,
  );

  // Chargement initial automatique sur le dernier canal utilisé
  if (channel) void load(8 * 1024 * 1024, msg, rerender);
}
