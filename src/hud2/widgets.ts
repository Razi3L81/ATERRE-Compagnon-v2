import { fmtCountdown } from '../util';
import { getHangarEpoch, hangarState, loadTimers, startVault, vaultInfo } from '../timers/engine';
import { loadRoute, runsStats } from '../route';
import type { TelField, TelSnapshot } from '../telemetry';
import { type Category, levelOf, type Profile, type WidgetInst } from './model';

/* Catalogue des widgets du HUD 2.0. Chaque widget rend du HTML sûr (tout texte externe passe par esc()). */

import { repState } from '../reputation';
import { cockpitKeyHint, cockpitKnown } from '../cockpit';

export interface WidgetCtx {
  tel: TelSnapshot | null;
  demo: boolean;
  now: number;
  vaultKey: string;
  routeKey: string;
}

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const nf0 = new Intl.NumberFormat('fr-FR');

const fmtNum = (n: number): string => (Math.abs(n) >= 1000 ? nf0.format(Math.round(n)) : String(Math.round(n * 10) / 10));
const fmtSecs = (s: number): string => fmtCountdown(s * 1000);
const fmtDist = (m: number): string =>
  m >= 1e9 ? `${(m / 1e9).toFixed(2)} Gm` : m >= 1e6 ? `${(m / 1e6).toFixed(2)} Mm` : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;

/** Renvoie la valeur demandée (ou une valeur de démo pendant l'édition sans le jeu). */
function F(c: WidgetCtx, id: string): TelField | undefined {
  if (c.demo) return DEMO_VALUES[id];
  return c.tel?.values?.[id];
}
const pct = (f?: TelField): string | null => (f?.frac != null ? `${Math.round(f.frac * 100)}` : null);
/** 0 ok, 1 attention, 2 danger, 3 critique ; off = -1 (éteint) ; na = -2. */
function stateOf(f?: TelField): number {
  if (!f) return -1;
  if (f.na) return -2;
  if (f.on !== null && f.on !== undefined) return f.on ? 1 : -1;
  const lvl = levelOf(f);
  return f.frac != null || f.num != null ? lvl : f.text ? 1 : -1;
}

const shortNames: Record<string, string> = {
  pwr_plants: 'RÉACT', pwr_engines: 'PROP', pwr_weapons: 'ARME', pwr_shields: 'BOUCL', pwr_coolers: 'REFROID',
  pwr_life_support: 'VIE', pwr_gravity_gen: 'GRAV', pwr_sensors: 'CAPT',
  ifcs_coupled: 'COUPL', ifcs_esp: 'ESP', ifcs_gravity_comp: 'GRAV', ifcs_cruise: 'CRUIS', ifcs_speed_limiter: 'LIM',
  ifcs_g_safe: 'G-SAFE', ifcs_prox_assist: 'PROX', ifcs_stability: 'STAB', ifcs_spacebrake_boost: 'FREIN',
  ann_pwr: 'ÉNERG', ann_wpn: 'ARME', ann_thr: 'PROP', ann_shld: 'BOUCL', ann_cool: 'REFR', ann_qdrv: 'QDRV',
  ann_radr: 'RADAR', ann_prox: 'PROX', ann_hit: 'IMPACT', ann_misl: 'MISS',
  wpn_gimbal: 'CARDAN', wpn_stagger: 'SÉQ', wpn_prec_lines: 'PRÉCIS', wpn_magnified: 'ZOOM',
  h2_fuel: 'H2', qt_fuel: 'QT', boost_reserves: 'BOOST',
  health: 'SANTÉ', oxygen: 'O₂', hunger: 'FAIM', thirst: 'SOIF', body_temp: 'TEMP', heart_rate: 'POULS',
  hull: 'COQUE', shields: 'BOUCLIERS', shield_front: 'AVANT', shield_back: 'ARRIÈRE', shield_left: 'GAUCHE', shield_right: 'DROITE',
  speed: 'VITESSE', alt: 'ALTITUDE', g_current: 'G', gravity: 'GRAV', intoxication: 'TOX',
};

/* ---------- Blocs de rendu réutilisés ---------- */
const panel = (cls: string, inner: string, width = 200): string =>
  `<div class="hw hp ${cls}" style="width:${width}px">${inner}</div>`;
const row = (k: string, v: string): string => `<div class="hrow"><span class="lab">${esc(k)}</span><b>${v}</b></div>`;

function ring(i: WidgetInst, f?: TelField): string {
  const val = f?.frac ?? 0;
  const R = 40;
  const arc = (frac: number) => `${(frac * 100).toFixed(1)} 100`;
  const num = f?.num != null ? fmtNum(f.num) : f?.text ?? '—';
  return `<div class="hw hw-ring lv${levelOf(f)}${f ? '' : ' na'}" style="width:96px">
<svg viewBox="0 0 96 96"><circle class="ticks" cx="48" cy="48" r="47" pathLength="200"/><circle class="trk" cx="48" cy="48" r="${R}" pathLength="100"/><circle class="arc" cx="48" cy="48" r="${R}" pathLength="100" stroke-dasharray="${arc(val)}" transform="rotate(-90 48 48)"/><text class="num" x="48" y="55">${esc(num)}</text><text class="unit" x="48" y="70">${esc(f?.unit ?? '')}</text></svg>
<div class="lab">${esc(i.opts.label || shortNames[i.opts.field ?? ''] || f?.label || i.opts.field)}</div></div>`;
}
function bar(i: WidgetInst, f?: TelField): string {
  const val = f?.frac ?? 0;
  return `<div class="hw hw-bar lv${levelOf(f)}${f ? '' : ' na'}" style="width:150px">
<div class="row"><span class="lab">${esc(i.opts.label || shortNames[i.opts.field ?? ''] || f?.label || i.opts.field)}</span><b>${esc(f?.text ?? '—')}</b></div>
<div class="bar"><i style="width:${(val * 100).toFixed(1)}%"></i></div></div>`;
}
function mini(i: WidgetInst, f?: TelField): string {
  const st = f ? (f.na ? 'na' : `lv${levelOf(f)}`) : 'na';
  return `<div class="hw hw-mini ${st}" style="width:auto"><span class="dot"></span>${esc(i.opts.label || shortNames[i.opts.field ?? ''] || f?.label || i.opts.field)}<b>${esc(f?.text ?? '—')}</b></div>`;
}
const lamp = (label: string, st: number, alert = false): string => {
  const cls = st === -2 ? 'na' : st === -1 ? `off${alert ? ' alert' : ''}` : st === 1 ? 'on' : st === 2 ? 'warn' : st === 3 ? 'crit' : 'on';
  return `<span class="lamp ${cls}"><i></i>${esc(label)}</span>`;
};

export interface WidgetDef {
  type: string;
  label: string;
  category: Category;
  /** Nécessite la télémétrie (vs widgets ATERRE locaux). */
  needsTel: boolean;
  variants?: { id: string; label: string }[];
  /** Champ principal modifiable (pour le sélecteur de l'éditeur). */
  fieldOpt?: boolean;
  render: (i: WidgetInst, c: WidgetCtx) => string;
}

export const DEFS: WidgetDef[] = [
  {
    type: 'gauge', label: 'Jauge', category: 'personnage', needsTel: true, variants: [{ id: 'ring', label: 'Cercle' }, { id: 'bar', label: 'Barre' }, { id: 'mini', label: 'Mini' }], fieldOpt: true,
    render: (i, c) => {
      const f = F(c, i.opts.field || 'health');
      return i.variant === 'bar' ? bar(i, f) : i.variant === 'mini' ? mini(i, f) : ring(i, f);
    },
  },
  {
    type: 'readout', label: 'Valeur', category: 'vaisseau', needsTel: true, variants: [{ id: 'big', label: 'Grande' }, { id: 'mini', label: 'Mini' }], fieldOpt: true,
    render: (i, c) => {
      const f = F(c, i.opts.field || 'speed');
      if (i.variant === 'mini') return mini(i, f);
      const num = f && f.kind !== 'enum' && f.num != null ? fmtNum(f.num) : f ? esc(f.name ?? f.text) : '—';
      return panel(`hw-read lv${levelOf(f)}${f ? '' : ' na'}`, `<div class="lab">${esc(i.opts.label || shortNames[i.opts.field ?? ''] || f?.label || i.opts.field)}</div><div class="big">${num}<span class="unit">${f?.unit && f.kind !== 'enum' ? esc(f.unit) : ''}</span></div>`, 170);
    },
  },
  {
    type: 'lamps', label: 'Témoins (au choix)', category: 'systemes', needsTel: true,
    render: (i, c) => {
      const ids = (i.opts.fields || 'pwr_engines,pwr_weapons,pwr_shields').split(',').map((s) => s.trim()).filter(Boolean);
      const lamps = ids.map((id) => lamp(shortNames[id] ?? F(c, id)?.label ?? id, stateOf(F(c, id)))).join('');
      return panel('hw-lamps', `${i.opts.title ? `<div class="lab">${esc(i.opts.title)}</div>` : ''}<div class="lamps">${lamps}</div>`, 190);
    },
  },
  {
    type: 'power', label: 'Énergie', category: 'vaisseau', needsTel: true,
    render: (_i, c) => {
      const ids = ['pwr_plants', 'pwr_engines', 'pwr_weapons', 'pwr_shields', 'pwr_coolers', 'pwr_life_support', 'pwr_gravity_gen', 'pwr_sensors'];
      return panel('hw-lamps', `<div class="lab">ÉNERGIE</div><div class="lamps">${ids.map((id) => lamp(shortNames[id], stateOf(F(c, id)))).join('')}</div>`, 190);
    },
  },
  {
    type: 'alerts', label: 'Alertes', category: 'systemes', needsTel: true,
    render: (_i, c) => {
      const ids = ['ann_pwr', 'ann_wpn', 'ann_thr', 'ann_shld', 'ann_cool', 'ann_qdrv', 'ann_radr', 'ann_prox', 'ann_hit', 'ann_misl'];
      return panel('hw-lamps', `<div class="lab">ALERTES</div><div class="lamps">${ids.map((id) => lamp(shortNames[id] ?? id, stateOf(F(c, id)), true)).join('')}</div>`, 190);
    },
  },
  {
    type: 'shields', label: 'Boucliers (croix)', category: 'vaisseau', needsTel: true,
    render: (_i, c) => {
      const R = 44;
      const pt = (a: number) => { const r = (a * Math.PI) / 180; return `${(60 + R * Math.sin(r)).toFixed(1)} ${(60 - R * Math.cos(r)).toFixed(1)}`; };
      const arc = (a0: number, a1: number, f?: TelField) => `<path class="seg lv${levelOf(f)}${f ? '' : ' na'}" d="M ${pt(a0)} A ${R} ${R} 0 0 1 ${pt(a1)}" pathLength="100" stroke-dasharray="${((f?.frac ?? 0) * 100).toFixed(1)} 100"/><path class="segtrk" d="M ${pt(a0)} A ${R} ${R} 0 0 1 ${pt(a1)}"/>`;
      const sf = F(c, 'shield_front'), sb = F(c, 'shield_back'), sl = F(c, 'shield_left'), sr = F(c, 'shield_right'), st = F(c, 'shields');
      const p = (f?: TelField) => pct(f) ?? '—';
      return `<div class="hw hw-shield${st ? '' : ' na'}"><svg viewBox="0 0 120 124"><g>${arc(-40, 40, sf)}${arc(50, 130, sr)}${arc(140, 220, sb)}${arc(230, 310, sl)}</g><polygon class="ship" points="60,40 71,76 60,69 49,76"/><text x="60" y="14" class="t">${p(sf)}</text><text x="60" y="121" class="t">${p(sb)}</text><text x="8" y="64" class="t">${p(sl)}</text><text x="112" y="64" class="t">${p(sr)}</text><text x="60" y="94" class="tot lv${levelOf(st)}">${p(st)}${pct(st) === null ? '' : '%'}</text></svg><div class="lab">BOUCLIERS</div></div>`;
    },
  },
  {
    type: 'quantum', label: 'Quantum', category: 'vaisseau', needsTel: true,
    render: (_i, c) => {
      const s = F(c, 'qt_state'), d = F(c, 'qt_dest'), eta = F(c, 'qt_eta'), dist = F(c, 'qt_dist'), sp = F(c, 'qt_spool'), ca = F(c, 'qt_calib'), fu = F(c, 'qt_fuel');
      const st = s?.name ?? s?.text ?? '—';
      const actif = !/^(idle|off|inactive|—?)$/i.test(st.trim());
      const mk = (lab: string, f?: TelField) => `<div class="mbar lv${levelOf(f)}"><span class="lab">${lab}</span><div class="bar"><i style="width:${((f?.frac ?? 0) * 100).toFixed(0)}%"></i></div></div>`;
      return panel(`hw-q ${actif ? '' : 'idle'}`, `<div class="hdr"><span class="lab">QUANTUM</span><b class="st">${esc(actif ? st : 'INACTIF')}</b></div>${row('DEST', esc(d?.name ?? d?.text ?? '—'))}<div class="duo"><div><span class="lab">ETA</span><b class="eta">${eta?.num != null ? fmtSecs(eta.num) : '—'}</b></div><div><span class="lab">DIST</span><b>${dist?.num != null ? fmtDist(dist.num) : '—'}</b></div></div>${mk('SPOOL', sp)}${mk('CALIB', ca)}${mk('CARB', fu)}`, 220);
    },
  },
  {
    type: 'weapons', label: 'Armes', category: 'armes', needsTel: true,
    render: (_i, c) => {
      const rdy = F(c, 'wpn_ready_count'), tot = F(c, 'wpn_total_count'), dec = F(c, 'wpn_decoys'), noi = F(c, 'wpn_noise'), pre = F(c, 'wpn_preset_name');
      return panel('hw-w', `<div class="lab">ARMES</div>${row('PRÊTES', `${rdy?.num != null ? nf0.format(rdy.num) : '—'} / ${tot?.num != null ? nf0.format(tot.num) : '—'}`)}${row('LEURRES', dec?.num != null ? nf0.format(dec.num) : '—')}${row('BRUIT', noi?.num != null ? nf0.format(noi.num) : '—')}${row('PRÉRÉGLAGE', esc(pre?.name ?? pre?.text ?? '—'))}`, 190);
    },
  },
  {
    type: 'perf', label: 'Performances', category: 'systemes', needsTel: true,
    render: (_i, c) => {
      const g = (id: string) => esc(F(c, id)?.text ?? '—');
      return panel('hw-w', `<div class="lab">PERFORMANCES</div>${row('FPS', g('fps'))}${row('PING', g('ping'))}${row('PERTES', g('packet_loss'))}${row('SERVEUR', g('server_fps'))}`, 160);
    },
  },
  {
    // Nom du shard lu directement dans le SDK (hors catalogue) + ping / FPS serveur du catalogue.
    // Le SDK n'expose aucun comptage de joueurs : on affiche honnêtement ce qui existe.
    type: 'server', label: 'Serveur & shard', category: 'systemes', needsTel: true,
    render: (_i, c) => {
      const shard = c.demo ? 'Shard de démonstration' : (c.tel?.shard_name || c.tel?.shard_id || null);
      const ping = F(c, 'ping'), sfps = F(c, 'server_fps');
      return panel('hw-w', `<div class="lab">SERVEUR</div>${row('SHARD', esc(shard ?? '—'))}${row('PING', ping?.num != null ? `${nf0.format(Math.round(ping.num))} ms` : '—')}${row('FPS SERVEUR', sfps?.num != null ? nf0.format(sfps.num) : '—')}`, 210);
    },
  },
  {
    type: 'status', label: 'Mode & poste', category: 'systemes', needsTel: true,
    render: (_i, c) => {
      const g = (id: string) => esc(F(c, id)?.name ?? F(c, id)?.text ?? '—');
      return panel('hw-w', `${row('MODE', g('master_mode'))}${row('OPÉRATEUR', g('operator_mode'))}${row('RÔLE', g('crew_role'))}${row('SIÈGE', g('seat_name'))}`, 190);
    },
  },
  {
    type: 'place', label: 'Lieu & contrat', category: 'aterre', needsTel: true,
    render: (_i, c) => {
      const loc = [F(c, 'location_system')?.text, F(c, 'location')?.text].filter(Boolean).join(' › ');
      const ct = c.demo ? { objective: 'Livrer le colis à Lorville', done: 1, total: 3 } : c.tel?.contract;
      return panel('hw-w', `${row('LIEU', esc(loc || '—'))}${row('JURIDICTION', esc(F(c, 'jurisdiction')?.text ?? '—'))}${row('VAISSEAU', esc(F(c, 'veh_name')?.text ?? '—'))}${ct?.objective ? `<div class="obj"><span class="lab">OBJECTIF ${ct.total ? `${ct.done}/${ct.total}` : ''}</span>${esc(ct.objective)}</div>` : ''}`, 240);
    },
  },
  {
    type: 'hangar', label: 'Hangar exécutif', category: 'aterre', needsTel: false,
    render: (_i, c) => {
      const hs = hangarState(c.demo ? c.now - 130 * 60_000 : getHangarEpoch(), c.now);
      const lights = [0, 1, 2, 3, 4].map((k) => `<i class="${k < hs.greenLights ? 'on' : ''}"></i>`).join('');
      if (!hs.calibrated) return panel('hw-h', `<div class="lab">HANGAR EXÉCUTIF</div><div class="lights">${lights}</div><div class="big sm">NON CALÉ</div>`, 220);
      return panel('hw-h', `<div class="lab">HANGAR EXÉCUTIF</div><div class="lights">${lights}</div><div class="big sm">${fmtCountdown(hs.remainingMs)}</div><div class="sub">${esc(hs.nextLabel)}</div>${row('OUVERTURE', hs.phase === 'open' ? '<span class="ok">OUVERT</span>' : fmtCountdown(hs.opensInMs))}${row('FERMETURE', hs.phase === 'reset' ? `fermé · rouvre ${fmtCountdown(hs.opensInMs)}` : fmtCountdown(hs.closesInMs))}${row('FIN DE CYCLE', fmtCountdown(hs.cycleLeftMs))}`, 220);
    },
  },
  {
    type: 'reputation', label: 'Réputation', category: 'aterre', needsTel: false,
    render: (i, _c) => {
      const st = repState(i.opts.faction || undefined);
      if (!st) return panel('hw-w', `${row('RÉPUTATION', 'non configurée')}`, 200);
      const pct = Math.round(st.frac * 100);
      const prog = st.maxed
        ? `<div class="obj"><span class="lab">RANG MAXIMAL</span><span class="ok">✦ ${esc(st.rank.name)}</span></div>`
        : `<div class="bar"><i style="width:${pct}%"></i></div><div class="sub"><span class="rep-remain">🎯 ${st.remaining.toLocaleString('fr-FR')} pts restants</span> → ${esc(st.next!.name)} · ${pct} %</div>`;
      return panel('hw-rep', `<div class="lab">RÉPUTATION — ${esc(st.faction.name.toUpperCase())}</div><div class="big sm">${esc(st.rank.name)}</div><div class="sub">${st.faction.points.toLocaleString('fr-FR')} pts${st.rankCount ? ` · rang ${st.rankIndex + 1}/${st.rankCount}` : ''}</div>${prog}`, 230);
    },
  },
  {
    type: 'cockpit', label: 'Cockpit cliquable', category: 'vaisseau', needsTel: false, variants: [{ id: 'grid', label: 'Grille' }, { id: 'row', label: 'Rangée' }],
    render: (i) => {
      const btns: { a: string; label: string }[] = [
        { a: 'v_toggle_landing_system', label: 'Train' },
        { a: 'v_lights', label: 'Lumières' },
        { a: 'v_toggle_all_doors', label: 'Portes' },
        { a: 'v_toggle_all_doorlocks', label: 'Verrouiller' },
        { a: 'v_toggle_all_portlocks', label: 'Ports armes/compo.' },
        { a: 'v_autoland', label: 'Auto-land' },
        { a: 'v_flightready', label: 'Prêt au vol' },
        { a: 'v_light_amplification_toggle', label: 'Ampli. lum.' },
      ];
      const cls = i.variant === 'row' ? 'hck row' : 'hck grid';
      const body = btns.map(({ a, label }) => {
        const known = cockpitKnown(a);
        const hint = cockpitKeyHint(a);
        return `<button class="hck-btn${known ? '' : ' na'}" data-cockpit="${esc(a)}"${known ? '' : ' title="Action absente des binds (cf. Réglages)"'}><b>${esc(label)}</b>${hint ? `<span>${esc(hint)}</span>` : ''}</button>`;
      }).join('');
      return `<div class="hw hp ${cls}" style="width:${i.variant === 'row' ? 340 : 190}px"><div class="lab">${esc(i.opts.label || 'COCKPIT')}</div>${body}</div>`;
    },
  },
  {
    type: 'vault', label: 'Porte du Vault', category: 'aterre', needsTel: false,
    render: (_i, c) => {
      const t = loadTimers();
      if (t.vault) {
        const v = vaultInfo(t.vault.anchor, t.vault.period * 1000, c.now);
        return panel(`hw-v ${v.state}`, `<div class="lab">PORTE DU VAULT</div><div class="big sm">${fmtCountdown(v.ms)}</div><div class="sub">${v.state === 'open' ? 'OUVERTE — entre maintenant' : v.state === 'warn' ? 'Ouverture imminente' : 'Fermée'}</div><button class="hbtn" data-act="vault">↺ La porte vient de s'ouvrir</button>`, 220);
      }
      return panel('hw-v', `<div class="lab">PORTE DU VAULT</div><button class="hbtn big" data-act="vault">LE VAULT S'OUVRE <small>${esc(c.vaultKey)}</small></button>`, 220);
    },
  },
  {
    type: 'timers', label: 'Timers actifs', category: 'aterre', needsTel: false,
    render: (_i, c) => {
      const list = c.demo
        ? [{ label: 'Imprimante Checkmate 1', end: c.now + 420_000 }, { label: 'Compboard 2', end: c.now + 1_300_000 }]
        : Object.values(loadTimers().cd).sort((a, b) => a.end - b.end).slice(0, 6);
      return panel('hw-w', `<div class="lab">TIMERS</div>${list.length ? list.map((t) => row(t.label, fmtCountdown(t.end - c.now))).join('') : '<div class="sub">Aucun timer actif</div>'}`, 220);
    },
  },
  {
    type: 'route', label: 'Route de trading', category: 'aterre', needsTel: false,
    render: (_i, c) => {
      const plan = c.demo
        ? { commodity: 'Or', profit: 182000, idx: 0, arrived: true, done: false, stops: [{ name: 'Admin - Lorville', alt: [], actions: ['Acheter 32× Or'] }, { name: 'Admin - Area18', alt: [], actions: ['Vendre 32× Or'] }] }
        : loadRoute();
      if (!plan) return panel('hw-r na', '<div class="lab">ROUTE</div><div class="sub">Aucune route suivie (module Trade Route)</div>', 240);
      const stop = plan.stops[plan.idx];
      const next = plan.stops[plan.idx + 1];
      const body = plan.done
        ? `<div class="ok">✔ Route terminée · +${nf0.format(Math.round(plan.profit))} aUEC</div>`
        : plan.arrived && stop
          ? `<div class="ok">✔ ICI : ${esc(stop.name)}</div>${stop.actions.map((a) => `<div class="act">• ${esc(a)}</div>`).join('')}${next ? `<div class="sub">Ensuite : ${esc(next.name)}</div>` : ''}`
          : stop
            ? `<div>▶ ALLER À : ${esc(stop.name)}</div>${stop.actions.map((a) => `<div class="act">• ${esc(a)}</div>`).join('')}`
            : '';
      return panel('hw-r', `<div class="lab">ROUTE · ${esc(plan.commodity)}</div>${body}<button class="hbtn" data-act="route-next">Étape suivante ▶ <small>${esc(c.routeKey)}</small></button>`, 240);
    },
  },
  {
    type: 'runs', label: 'My Runs (profits)', category: 'aterre', needsTel: false,
    render: (_i, c) => {
      const st = c.demo ? { today: 94_500, todayCount: 2, profit: 1_240_000, count: 7, week: 310_000 } : runsStats();
      return panel('hw-runs', `<div class="lab">MY RUNS</div><div class="big sm">+${nf0.format(st.today)} aUEC</div><div class="sub">aujourd'hui · ${st.todayCount} run${st.todayCount > 1 ? 's' : ''}</div>${row('Semaine', `${nf0.format(st.week)} aUEC`)}${row('Depuis toujours', `${nf0.format(st.profit)} aUEC`)}`, 220);
    },
  },
];

export const WIDGETS: Record<string, WidgetDef> = Object.fromEntries(DEFS.map((d) => [d.type, d]));

/* ---------- Présélections de l'éditeur ---------- */
export interface Preset { label: string; category: Category; type: string; variant?: string; opts?: Record<string, string>; profiles: Profile[] }
const FOOT: Profile[] = ['foot', 'eva'];
const SEAT: Profile[] = ['seat'];
const ALLP: Profile[] = ['foot', 'eva', 'seat'];
export const PRESETS: Preset[] = [
  { label: 'Santé', category: 'personnage', type: 'gauge', variant: 'ring', opts: { field: 'health' }, profiles: FOOT },
  { label: 'Oxygène', category: 'personnage', type: 'gauge', variant: 'ring', opts: { field: 'oxygen' }, profiles: FOOT },
  { label: 'Faim', category: 'personnage', type: 'gauge', variant: 'bar', opts: { field: 'hunger' }, profiles: FOOT },
  { label: 'Soif', category: 'personnage', type: 'gauge', variant: 'bar', opts: { field: 'thirst' }, profiles: FOOT },
  { label: 'Température du corps', category: 'personnage', type: 'gauge', variant: 'bar', opts: { field: 'body_temp' }, profiles: FOOT },
  { label: 'Rythme cardiaque', category: 'personnage', type: 'readout', variant: 'mini', opts: { field: 'heart_rate' }, profiles: FOOT },
  { label: 'Gravité', category: 'personnage', type: 'readout', variant: 'mini', opts: { field: 'gravity' }, profiles: FOOT },
  { label: 'Intoxication', category: 'personnage', type: 'readout', variant: 'mini', opts: { field: 'intoxication' }, profiles: FOOT },
  { label: 'Vitesse', category: 'vaisseau', type: 'readout', variant: 'big', opts: { field: 'speed' }, profiles: SEAT },
  { label: 'Altitude', category: 'vaisseau', type: 'readout', variant: 'big', opts: { field: 'alt' }, profiles: SEAT },
  { label: 'Force G', category: 'vaisseau', type: 'readout', variant: 'big', opts: { field: 'g_current' }, profiles: SEAT },
  { label: 'Coque', category: 'vaisseau', type: 'gauge', variant: 'ring', opts: { field: 'hull' }, profiles: SEAT },
  { label: 'Boucliers', category: 'vaisseau', type: 'shields', profiles: SEAT },
  { label: 'Énergie', category: 'vaisseau', type: 'power', profiles: SEAT },
  { label: 'Quantum', category: 'vaisseau', type: 'quantum', profiles: SEAT },
  { label: 'Carburant H2', category: 'vaisseau', type: 'gauge', variant: 'bar', opts: { field: 'h2_fuel' }, profiles: SEAT },
  { label: 'Carburant quantum', category: 'vaisseau', type: 'gauge', variant: 'bar', opts: { field: 'qt_fuel' }, profiles: SEAT },
  { label: 'Réserve de boost', category: 'vaisseau', type: 'gauge', variant: 'bar', opts: { field: 'boost_reserves' }, profiles: SEAT },
  { label: 'ICFS', category: 'vaisseau', type: 'lamps', opts: { title: 'ICFS', fields: 'ifcs_coupled,ifcs_esp,ifcs_gravity_comp,ifcs_cruise,ifcs_speed_limiter,ifcs_g_safe' }, profiles: SEAT },
  { label: 'Armes', category: 'armes', type: 'weapons', profiles: SEAT },
  { label: "Options d'armes", category: 'armes', type: 'lamps', opts: { title: 'ARMES', fields: 'wpn_gimbal,wpn_stagger,wpn_prec_lines,wpn_magnified' }, profiles: SEAT },
  { label: 'Alertes', category: 'systemes', type: 'alerts', profiles: SEAT },
  { label: 'Performances', category: 'systemes', type: 'perf', profiles: ALLP },
  { label: 'Serveur & shard', category: 'systemes', type: 'server', profiles: ALLP },
  { label: 'Mode & poste', category: 'systemes', type: 'status', profiles: SEAT },
  { label: 'Lieu & contrat', category: 'aterre', type: 'place', profiles: ALLP },
  { label: 'Réputation', category: 'aterre', type: 'reputation', profiles: ALLP },
  { label: 'Hangar exécutif', category: 'aterre', type: 'hangar', profiles: ALLP },
  { label: 'Cockpit cliquable', category: 'vaisseau', type: 'cockpit', profiles: SEAT },
  { label: 'Porte du Vault', category: 'aterre', type: 'vault', profiles: ALLP },
  { label: 'Timers actifs', category: 'aterre', type: 'timers', profiles: ALLP },
  { label: 'Route de trading', category: 'aterre', type: 'route', profiles: ALLP },
];

/* ---------- Valeurs de démonstration (mode édition sans le jeu) ---------- */
const g = (text: string, frac: number, max = 100, low: (number | null)[] = [50, 25, 10]): TelField => ({ label: '', kind: 'gauge', unit: '', text, num: frac * max, max, frac, on: null, na: false, name: null, low, high: [null, null, null] });
export const DEMO_VALUES: Record<string, TelField> = {
  health: g('86.0', 0.86), oxygen: g('98.0', 0.98), hunger: g('62.0', 0.62, 100, [25, 10, 5]), thirst: g('45.0', 0.45, 100, [25, 10, 5]),
  body_temp: g('37.2 °C', 0.6, 100, [null, null, null]), heart_rate: { label: 'BPM', kind: 'scalar', unit: 'BPM', text: '88 BPM', num: 88, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [120, 150, 180] },
  gravity: { label: 'G', kind: 'scalar', unit: 'G', text: '1.0 G', num: 1, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  intoxication: g('0', 0, 100, [null, null, null]),
  uec: { label: 'aUEC', kind: 'count', unit: '', text: '1 234 567', num: 1234567, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  speed: { label: 'km/h', kind: 'scalar', unit: 'km/h', text: '1 075 km/h', num: 1075, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  alt: { label: 'm', kind: 'scalar', unit: 'm', text: '2 450 m', num: 2450, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  g_current: { label: 'G', kind: 'scalar', unit: 'G', text: '3.4 G', num: 3.4, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [6, 8, 10] },
  hull: g('100%', 1, 100, [50, 25, 10]), shields: g('75%', 0.75, 100, [50, 25, 10]),
  shield_front: g('80%', 0.8, 100, [50, 25, 10]), shield_back: g('65%', 0.65, 100, [50, 25, 10]), shield_left: g('90%', 0.9, 100, [50, 25, 10]), shield_right: g('20%', 0.2, 100, [50, 25, 10]),
  h2_fuel: g('64%', 0.64, 100, [20, 10, 5]), qt_fuel: g('81%', 0.81, 100, [20, 10, 5]), boost_reserves: g('100%', 1, 100, [25, 10, 5]),
  pwr_plants: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  pwr_engines: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  pwr_weapons: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  pwr_shields: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  pwr_coolers: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  pwr_life_support: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  pwr_gravity_gen: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  pwr_sensors: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ifcs_coupled: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ifcs_esp: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ifcs_g_safe: { label: '', kind: 'bool', unit: null, text: 'ON', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_pwr: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_wpn: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_thr: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_shld: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_cool: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: true, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_qdrv: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_radr: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_prox: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_hit: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ann_misl: { label: '', kind: 'bool', unit: null, text: 'OFF', num: null, max: null, frac: null, on: false, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  qt_state: { label: '', kind: 'enum', unit: null, text: 'CRUISE', num: null, max: null, frac: null, on: null, na: false, name: 'CRUISE', low: [null, null, null], high: [null, null, null] },
  qt_dest: { label: '', kind: 'enum', unit: null, text: 'Port Olisipo', num: null, max: null, frac: null, on: null, na: false, name: 'Port Olisipo', low: [null, null, null], high: [null, null, null] },
  qt_eta: { label: 's', kind: 'scalar', unit: 's', text: '58 s', num: 58, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  qt_dist: { label: 'm', kind: 'scalar', unit: 'm', text: '84 200 m', num: 84200, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  qt_spool: g('72%', 0.72, 100, [null, null, null]), qt_calib: g('35%', 0.35, 100, [null, null, null]),
  wpn_ready_count: { label: '', kind: 'count', unit: null, text: '4', num: 4, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  wpn_total_count: { label: '', kind: 'count', unit: null, text: '6', num: 6, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  wpn_decoys: { label: '', kind: 'count', unit: null, text: '24', num: 24, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  wpn_noise: { label: '', kind: 'count', unit: null, text: '12', num: 12, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  wpn_preset_name: { label: '', kind: 'enum', unit: null, text: 'PRÉSET A', num: null, max: null, frac: null, on: null, na: false, name: 'PRÉSET A', low: [null, null, null], high: [null, null, null] },
  fps: { label: '', kind: 'scalar', unit: 'fps', text: '62 fps', num: 62, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  ping: { label: '', kind: 'scalar', unit: 'ms', text: '34 ms', num: 34, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  packet_loss: { label: '', kind: 'scalar', unit: '', text: '0 %', num: 0, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  server_fps: { label: '', kind: 'scalar', unit: 'fps', text: '30 fps', num: 30, max: null, frac: null, on: null, na: false, name: null, low: [null, null, null], high: [null, null, null] },
  master_mode: { label: '', kind: 'enum', unit: null, text: 'NAVAL', num: null, max: null, frac: null, on: null, na: false, name: 'NAVAL', low: [null, null, null], high: [null, null, null] },
  operator_mode: { label: '', kind: 'enum', unit: null, text: 'PILOTE', num: null, max: null, frac: null, on: null, na: false, name: 'PILOTE', low: [null, null, null], high: [null, null, null] },
  crew_role: { label: '', kind: 'enum', unit: null, text: 'Pilote', num: null, max: null, frac: null, on: null, na: false, name: 'Pilote', low: [null, null, null], high: [null, null, null] },
  seat_name: { label: '', kind: 'enum', unit: null, text: 'Siège pilote', num: null, max: null, frac: null, on: null, na: false, name: 'Siège pilote', low: [null, null, null], high: [null, null, null] },
  location_system: { label: '', kind: 'enum', unit: null, text: 'Stanton', num: null, max: null, frac: null, on: null, na: false, name: 'Stanton', low: [null, null, null], high: [null, null, null] },
  location: { label: '', kind: 'enum', unit: null, text: 'Area18', num: null, max: null, frac: null, on: null, na: false, name: 'Area18', low: [null, null, null], high: [null, null, null] },
  jurisdiction: { label: '', kind: 'enum', unit: null, text: 'UEE', num: null, max: null, frac: null, on: null, na: false, name: 'UEE', low: [null, null, null], high: [null, null, null] },
  veh_name: { label: '', kind: 'enum', unit: null, text: 'Ares Star Fighter Inferno', num: null, max: null, frac: null, on: null, na: false, name: 'Ares Star Fighter Inferno', low: [null, null, null], high: [null, null, null] },
};
