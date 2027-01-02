/* Journal de bord — vue complète à la Citizen Telemetry : barre de stats globale,
   sessions groupées par mois et dépliables (missions, blueprints, pertes, kills PvP,
   achats/ventes, note, copie Discord), onglet Blueprints relié au plugin du site. */

import { invoke } from '@tauri-apps/api/core';
import { h, clear, lsGet, lsSet } from '../util';
import { getJson } from '../api';
import { openCraftFor } from './craft';
import {
  RunEntry, LogbookSession, Mission, joinRestarts, logbookTotals, monthGroups,
  durationText, amountText, shipName, placeName, missionMark, sessionText, sessionPlainText, worthTelling,
} from '../logbook';

interface Install { channel: string; path: string }

const NOTE_KEY = (start: string) => `aterre_logbook_note_${start}`;

let installs: Install[] = [];
let channel: string | null = null;
let sessions: LogbookSession[] = [];
let tab: 'journal' | 'blueprints' = 'journal';
let open = new Set<string>(); // sessions dépliées
let repaint: () => void = () => {}; // re-rendu global (posé par renderLogbook)

const btn = (label: string, onclick: () => void, primary = false) =>
  h('button', { class: `btn small${primary ? ' primary' : ''}`, type: 'button', onclick }, label);

const chip = (label: string, cls = '') => h('span', { class: `chip ${cls}` }, label);

function stat(label: string, value: string): HTMLElement {
  return h('div', { class: 'stat' }, h('b', {}, value), h('span', {}, label));
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h('textarea', { style: 'position:fixed;opacity:0' }, text);
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

/* ================================ JOURNAL ================================ */

function statsBar(): HTMLElement {
  const t = logbookTotals(sessions);
  const bar = h('div', { class: 'stat-row lb-stats' });
  bar.append(
    stat('sessions', String(t.sessions)),
    stat('heures de vol', String(t.hours)),
    stat('missions réussies', String(t.missionsDone)),
    stat('échouées · abandonnées', `${t.missionsFailed} · ${t.missionsAbandoned}`),
    stat('blueprints', String(t.blueprints)),
    stat('sauts quantum', String(t.quantum)),
    stat('vaisseaux perdus', String(t.shipsLost)),
    stat('kills PvP', `${t.kills} · ${t.deaths}`),
    stat('aUEC dépensé · vendu', `${amountText(t.spent)} · ${amountText(t.sold)}`),
  );
  if (t.mostFlown) bar.append(stat('le plus piloté', shipName(t.mostFlown)));
  return bar;
}

function missionRow(m: Mission): HTMLElement {
  const cls = m.state === 'completed' ? 'ok' : m.state === 'failed' ? 'danger' : m.state === 'interrupted' || m.state === 'abandoned' ? 'warn' : '';
  const ending = m.ending && m.ending.type !== 'Complete' ? ` · ${m.ending.reason || m.ending.type}` : '';
  const where = m.world ? ` — ${m.world}` : '';
  return h('div', { class: 'lb-mission' },
    h('span', { class: `lb-mark ${cls}` }, missionMark(m)),
    h('span', { class: 'lb-mission-title' }, m.title ?? m.contract ?? 'Mission'),
    where ? h('span', { class: 'small muted' }, where) : '',
    h('span', { class: `lb-state ${cls}` }, m.state),
    ending ? h('span', { class: 'small muted' }, ending) : '',
  );
}

function section(title: string, rows: HTMLElement[], empty = ''): HTMLElement | null {
  if (!rows.length) {
    if (!empty) return null;
    return h('div', { class: 'lb-sec' }, h('h4', {}, title), h('p', { class: 'small muted' }, empty));
  }
  return h('div', { class: 'lb-sec' }, h('h4', {}, title), ...rows);
}

function sessionDetail(s: LogbookSession): HTMLElement {
  const detail = h('div', { class: 'lb-detail' });

  /* entête : fin + copies */
  const endInfo = s.quit
    ? `Fin : ${s.quit}${s.restarts > 1 ? ` · ${s.restarts} lancements` : ''}`
    : s.closed ? 'Fin : quitté proprement' : 'Fin : crash ou fermeture du jeu';
  const actions = h('div', { class: 'toolbar' },
    h('span', { class: 'small muted' }, endInfo),
    h('span', { class: 'right' }),
    btn('Copier pour Discord', () => void copy(sessionText(s))),
    btn('Copier en texte', () => void copy(sessionPlainText(s))),
  );
  detail.append(actions);

  /* missions */
  const missions = s.missions.map(missionRow);
  const missionsSec = section(`Missions (${s.missions.length})`, missions, 'Aucune mission terminée dans cette session.');
  if (missionsSec) detail.append(missionsSec);

  /* blueprints — un clic ouvre le détail Craft (recette, qualité, minage) */
  const bps = s.blueprints.map((b) => {
    const row = h('div', { class: 'lb-mission', style: 'cursor:pointer', title: 'Voir la recette dans Craft' },
      h('span', { class: 'lb-mark ok' }, '📐'),
      h('span', { class: 'lb-mission-title' }, b.name),
      b.at ? h('span', { class: 'small muted' }, new Date(b.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })) : '',
      h('span', { class: 'small muted' }, 'voir la recette ↗'),
    );
    row.addEventListener('click', (ev) => { ev.stopPropagation(); openCraftFor(b.name); });
    return row;
  });
  const bpSec = section(`Blueprints reçus (${s.blueprints.length})`, bps);
  if (bpSec) detail.append(bpSec);

  /* pertes */
  const lost = s.lost.map((l) => h('div', { class: 'lb-mission' },
    h('span', { class: 'lb-mark danger' }, '💥'),
    h('span', { class: 'lb-mission-title' }, shipName(l.ship)),
    h('span', { class: 'lb-state danger' }, (l.reason || '?').toUpperCase()),
    l.killer ? h('span', { class: 'small muted' }, `par ${l.killer}`) : '',
  ));
  const lostSec = section(`Vaisseaux perdus (${s.lost.length})`, lost);
  if (lostSec) detail.append(lostSec);

  /* kills PvP */
  const killRows = s.kills.filter((k) => k.killerGeid === s.geid || (s.character && k.killer === s.character))
    .map((k) => {
      const ia = !k.victimOwner || k.victimOwner === '0';
      return h('div', { class: 'lb-mission' },
        h('span', { class: 'lb-mark ok' }, '⚔️'),
        h('span', { class: 'lb-mission-title' }, `${k.killer} a détruit ${shipName(k.ship) || '?'}`),
        h('span', { class: 'small muted' }, ia ? 'IA' : 'joueur'),
      );
    });
  const killSec = section('Combat — vaisseaux détruits', killRows);
  if (killSec) detail.append(killSec);

  /* achats / ventes */
  const buys = s.purchases.map((p) => h('div', { class: 'lb-mission' },
    h('span', { class: 'lb-mission-title' }, `${p.qty} × ${p.item}`),
    h('span', { class: 'lb-state ok' }, `${amountText(p.price)} aUEC`),
    h('span', { class: 'small muted' }, placeName(p.shop)),
  ));
  const sells = s.sales.map((v) => h('div', { class: 'lb-mission' },
    h('span', { class: 'lb-mission-title' }, `${v.qty} × ${v.item} vendus`),
    h('span', { class: 'lb-state ok' }, `+${amountText(v.amount)} aUEC`),
    h('span', { class: 'small muted' }, placeName(v.shop)),
  ));
  const spent = s.purchases.reduce((sum, p) => sum + p.price * p.qty, 0);
  const sold = s.sales.reduce((sum, v) => sum + v.amount, 0);
  const tradeSec = section(`Achats · ventes (${amountText(spent)} · ${amountText(sold)} aUEC)`, [...buys, ...sells]);
  if (tradeSec) detail.append(tradeSec);

  /* note */
  const note = h('textarea', { class: 'lb-note', placeholder: 'Une note sur cette session…' }) as HTMLTextAreaElement;
  note.value = lsGet(NOTE_KEY(s.start), '');
  const saved = h('span', { class: 'small muted' }, '');
  note.addEventListener('input', () => { saved.textContent = ''; });
  const saveBtn = btn('Enregistrer la note', () => {
    lsSet(NOTE_KEY(s.start), note.value);
    saved.textContent = 'Note enregistrée ✓';
  });
  detail.append(section('Note', [note, h('div', { class: 'toolbar' }, saveBtn, saved)]!)!);

  return detail;
}

function sessionCard(s: LogbookSession): HTMLElement {
  const key = s.start;
  const isOpen = open.has(key);
  const card = h('div', { class: `lb-card${isOpen ? ' open' : ''}` });
  const head = h('button', { class: 'lb-head', type: 'button' });
  const d = new Date(s.start);
  const date = d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  const done = s.missions.filter((m) => m.state === 'completed').length;
  const bad = s.missions.filter((m) => m.state === 'failed' || m.state === 'abandoned').length;
  const interrupted = s.missions.filter((m) => m.state === 'interrupted').length;
  const spent = s.purchases.reduce((sum, p) => sum + p.price * p.qty, 0);
  const sold = s.sales.reduce((sum, v) => sum + v.amount, 0);

  head.append(
    h('span', { class: 'lb-stripe' }),
    h('span', { class: 'lb-date' }, `${date} ${time}`),
    h('span', { class: 'lb-dur' }, durationText(s.start, s.end)),
    h('span', { class: 'lb-ships' }, s.ships.slice(0, 3).map(shipName).join(' · ') || '—'),
    h('span', { class: 'chips lb-badges' },
      done ? chip(`✔ ${done}`, 'ok') : '',
      bad ? chip(`✘ ${bad}`, 'danger') : '',
      interrupted ? chip(`⏸ ${interrupted}`, 'warn') : '',
      s.blueprints.length ? chip(`📐 ${s.blueprints.length}`) : '',
      s.quantum ? chip(`QT ${s.quantum}`) : '',
      s.lost.length ? chip(`LOST ${s.lost.length}`, 'danger') : '',
      s.kills.length ? chip(`⚔ ${s.kills.length}`) : '',
      spent || sold ? chip(`⚙ ${amountText(spent)} · ${amountText(sold)}`) : '',
    ),
    h('span', { class: 'lb-branch' }, `${s.branch}${s.version ? ` ${s.version}` : ''}`),
    h('span', { class: 'lb-arrow' }, isOpen ? '▾' : '▸'),
  );
  head.addEventListener('click', () => {
    if (open.has(key)) open.delete(key);
    else open.add(key);
    repaint();
  });

  card.append(head);
  if (isOpen) card.append(sessionDetail(s));
  return card;
}

function journalView(body: HTMLElement) {
  clear(body);
  if (!sessions.length) {
    body.append(h('p', { class: 'muted' }, 'Aucune session trouvée — lance le jeu ou vérifie le canal choisi.'));
    return;
  }
  body.append(statsBar());
  for (const month of monthGroups(sessions)) {
    body.append(h('h3', { class: 'lb-month' }, month.label));
    for (const s of month.sessions) body.append(sessionCard(s));
  }
}

/* ============================== BLUEPRINTS ============================== */

function blueprintTab(body: HTMLElement, msg: HTMLElement) {
  clear(body);

  // Les blueprints du catalogue sont désormais fournis par le module « Craft » dédié.
  const received = new Map<string, { name: string; at: string }>();
  for (const s of sessions) for (const b of s.blueprints) received.set(`${b.name}@${b.at}`, b);
  const list = [...received.values()].sort((a, b) => (a.at < b.at ? 1 : -1));

  body.append(h('h3', {}, `Blueprints reçus en jeu (${list.length})`));
  if (!list.length) {
    body.append(h('p', { class: 'small muted' }, 'Aucun blueprint reçu dans les logs du canal choisi. Le catalogue complet est dans le module Craft.'));
  } else {
    const wrap = h('div', { class: 'lb-bp-list' });
    for (const b of list) {
      const row = h('div', { class: 'lb-mission', style: 'cursor:pointer', title: 'Voir la recette dans Craft' },
        h('span', { class: 'lb-mark ok' }, '📐'),
        h('span', { class: 'lb-mission-title' }, b.name),
        h('span', { class: 'small muted' }, new Date(b.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })),
        h('span', { class: 'small muted' }, 'voir la recette ↗'),
      );
      row.addEventListener('click', () => openCraftFor(b.name));
      wrap.append(row);
    }
    body.append(wrap);
  }
  void msg;
}

/* ================================ VUE ================================ */

export async function renderLogbook(container: HTMLElement) {
  container.replaceChildren();

  if (!installs.length) {
    try { installs = await invoke<Install[]>('game_installs'); } catch { installs = []; }
  }
  if (!channel && installs.length) channel = installs[0].path;

  const head = h('div', { class: 'toolbar' });
  const msg = h('p', { class: 'small muted' }, '');
  const tabs = h('div', { class: 'toolbar' });
  const body = h('div', { class: 'lb-body' });

  const paint = () => {
    if (tab === 'journal') journalView(body);
    else blueprintTab(body, msg);
    for (const b of tabs.querySelectorAll('button')) b.classList.toggle('primary', b.textContent?.toLowerCase().startsWith(tab === 'journal' ? 'journal' : 'blueprints'));
  };
  repaint = paint;

  const chanSel = h('select', { class: 'lb-sel' }) as HTMLSelectElement;
  for (const i of installs) chanSel.append(h('option', { value: i.path }, `${i.channel} — ${i.path}`));
  if (channel) chanSel.value = channel;
  chanSel.addEventListener('change', () => { channel = chanSel.value; void load(); });

  const reload = btn('Actualiser', () => void load(), true);
  const tabJournal = btn('Journal', () => { tab = 'journal'; paint(); });
  const tabBp = btn('Blueprints', () => { tab = 'blueprints'; paint(); });
  tabs.append(tabJournal, tabBp);

  head.append(chanSel, reload);

  container.append(
    h('h2', {}, 'Journal de bord'),
    h('p', { class: 'small muted' },
      'Sessions, vaisseaux pilotés, missions, blueprints, pertes, kills PvP et aUEC — reconstruits depuis game.log du canal choisi (avec les sauvegardes logbackups). Tout reste sur ton PC.'),
    head, msg, tabs, body,
  );

  async function load() {
    if (!channel) {
      msg.textContent = 'Aucun canal Star Citizen détecté — configure le dossier du jeu dans les réglages.';
      return;
    }
    msg.textContent = 'Lecture des logs…';
    try {
      const r = await invoke<{ entries: RunEntry[]; files: { name: string; lines: number }[]; runs: number }>('sc_logbook', { channelPath: channel });
      sessions = joinRestarts(r.entries);
      const told = sessions.filter(worthTelling).length;
      msg.textContent = `${r.runs} exécution(s) lue(s) sur ${r.files.length} fichier(s) → ${sessions.length} session(s) (${told} racontables).`;
      paint();
    } catch (e) {
      sessions = [];
      msg.textContent = `Erreur : ${e instanceof Error ? e.message : String(e)}`;
      paint();
    }
  }

  if (channel) void load();
  else paint();
}
