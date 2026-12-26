import { SUPPORT_URL } from '../config';
import { FIELD_LABELS, TEL_AUTO_KEY, TEL_PORT_KEY, Tel, TelAction, TelSnapshot, lastPollError, lastTelemetry, telAutoEnabled, telPort } from '../telemetry';
import { clear, debounce, extLink, h, lsSet, norm, toast } from '../util';

const STATUS_TEXT: Record<string, [string, string]> = {
  connected: ['Connecté au jeu', 'chip ok'],
  connecting: ['Connexion en cours…', 'chip warn'],
  unauthenticated: ['Passphrase refusée', 'chip danger'],
  disconnected: ['Non connecté', 'chip'],
};
const GAME_STATE: Record<string, string> = { front_end: 'Menu principal', loading: 'Chargement', in_game: 'En jeu' };
const ORDER = ['location_system', 'location', 'jurisdiction', 'armistice_zone', 'veh_name', 'veh_manufacturer', 'veh_class', 'master_mode', 'operator_mode', 'speed', 'qt_state', 'qt_dest', 'qt_eta', 'qt_dist', 'uec', 'crime_stat'];

export async function renderTelemetry(container: HTMLElement) {
  clear(container);
  const page = h('div', { class: 'view' });
  container.append(page);

  const statusChip = h('span', { class: 'chip' }, 'Non connecté');
  const stateLine = h('p', { class: 'muted small' }, '');
  const errorLine = h('p', { class: 'error small' }, '');
  const diagLine = h('p', { class: 'small' }, '');
  const port = h('input', { type: 'number', min: '1024', max: '65535', value: String(telPort()), 'aria-label': 'Port' });
  port.addEventListener('change', () => lsSet(TEL_PORT_KEY, Number(port.value) || 2942));
  const pass = h('input', { type: 'password', placeholder: 'Passphrase du jeu (Options → Comms, FOIP, VR & Head Tracking)', autocomplete: 'off' });
  const remember = h('input', { type: 'checkbox', checked: true });
  const auto = h('input', { type: 'checkbox', checked: telAutoEnabled() });
  auto.addEventListener('change', () => lsSet(TEL_AUTO_KEY, auto.checked));

  const connect = async () => {
    errorLine.textContent = '';
    try { await Tel.connect(pass.value, remember.checked); pass.value = ''; } catch (e) { errorLine.textContent = String(e); }
  };
  pass.addEventListener('keydown', (e) => { if (e.key === 'Enter') void connect(); });

  const connBox = h('section', { class: 'panel' },
    h('h2', {}, 'Connexion au jeu'), h('div', { class: 'toolbar' }, statusChip, stateLine),
    h('div', { class: 'toolbar' }, pass),
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn primary small', type: 'button', onclick: () => void connect() }, 'Se connecter'),
      h('button', { class: 'btn small', type: 'button', onclick: () => void Tel.disconnect() }, 'Se déconnecter'),
      h('button', { class: 'btn danger small', type: 'button', onclick: async () => { await Tel.forget(); toast('Passphrase supprimée de cet ordinateur.'); } }, 'Oublier la passphrase')),
    h('label', { class: 'check' }, remember, ' Mémoriser la passphrase (Gestionnaire d’identification de Windows)'),
    h('label', { class: 'check' }, auto, ' Me connecter automatiquement au lancement du Compagnon'),
    errorLine,
    diagLine,
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', type: 'button', onclick: async () => {
        diagLine.className = 'small muted'; diagLine.textContent = 'Test en cours…';
        try {
          const r = await Tel.probe();
          if (r.reachable) { diagLine.className = 'small ok-text'; diagLine.textContent = `Le service du jeu répond sur ${r.addr}. Si la connexion échoue quand même, la passphrase est en cause : copie-la avec le bouton du jeu (sans espace) ou régénère-en une.`; }
          else { diagLine.className = 'small error'; diagLine.textContent = `Rien n’écoute sur ${r.addr} (${r.detail}). Vérifie : le jeu est lancé, « Game Telemetry » = Oui (réactive-le si besoin), et le port (grpc.client.server.port, 2942 par défaut).`; }
        } catch (e) { diagLine.className = 'small error'; diagLine.textContent = String(e); }
      } }, 'Tester la connexion'),
      h('button', { class: 'btn small', type: 'button', onclick: async () => {
        try { const p = await Tel.openGameFolder(); toast(`Dossier ouvert : ${p}`); } catch (e) { toast(String(e), 8000); }
      } }, 'Ouvrir le dossier du jeu'),
      h('label', { class: 'field' }, h('span', {}, 'Port (avancé)'), port)),
    h('details', {}, h('summary', { class: 'small' }, 'À quoi sert le dossier du jeu ?'),
      h('div', { class: 'small muted' },
        h('p', {}, 'Il contient « user.cfg » (réglages du jeu) et « Game.log » (journal). Le Compagnon ne les lit ni ne les modifie : le bouton ouvre seulement l’Explorateur.'),
        h('p', {}, 'Alternative au menu du jeu : dans user.cfg, ajoute ces lignes puis relance le jeu :'),
        h('pre', { class: 'code' }, 'server.game.telemetry.enabled = 1\nserver.game.telemetry.trigger.actions.enabled = 1\nserver.game.telemetry.passphrase = ta-passphrase'),
        h('p', {}, 'Si une ligne « server.game.telemetry.passphrase » existe déjà, c’est elle qui fait foi.'))),
    h('details', {}, h('summary', { class: 'small' }, 'Comment activer la télémétrie dans le jeu ?'),
      h('ol', { class: 'small muted' },
        h('li', {}, 'Dans Star Citizen : Options → Comms, FOIP, VR & Head Tracking, tout en bas de la liste.'),
        h('li', {}, 'Mets « Game Telemetry » sur Oui. Optionnel : « Game Telemetry Actions » (pour les boutons d’actions) et « Debug Info ».'),
        h('li', {}, 'Clique sur « Game Telemetry Passphrase » : elle est copiée dans le presse-papiers. Colle-la ici.'),
        h('li', {}, 'Laisse « Local Services Access » sur « Local Only » : le service n’est alors joignable que depuis ce PC.'))),
  );

  const liveGrid = h('div', { class: 'kv-grid' });
  const liveBox = h('section', { class: 'panel' }, h('h2', {}, 'En direct'), liveGrid);
  const contractBox = h('section', { class: 'panel' }, h('h2', {}, 'Contrat suivi'), h('div', {}));
  const actionsMsg = h('p', { class: 'muted small' }, '');
  const actionsList = h('div', {});
  const actionFilter = h('input', { type: 'search', placeholder: 'Filtrer les actions (ex. mining, lights, door)…' });
  const actionsBox = h('section', { class: 'panel wide' },
    h('h2', {}, 'Actions du jeu'),
    h('p', { class: 'muted small' }, 'Chaque bouton envoie UNE action au jeu, uniquement quand tu cliques. Le jeu peut la refuser (menu ouvert, cinématique…). Rien n’est déclenché automatiquement.'),
    actionFilter, actionsMsg, actionsList);

  page.append(
    h('header', { class: 'view-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Star Citizen · données locales'), h('h1', {}, 'Télémétrie du jeu'),
      h('p', { class: 'muted' }, 'Lit les informations que le jeu met à disposition sur ton ordinateur : lieu, vaisseau, quantum, contrat suivi…'))),
    h('div', { class: 'grid-2' }, connBox, h('div', { class: 'form-stack' }, liveBox, contractBox)),
    actionsBox,
    h('section', { class: 'panel' },
      h('h4', {}, 'À propos de cette fonction'),
      h('p', { class: 'small muted' }, 'ATERRE Compagnon est un outil communautaire gratuit et non commercial, indépendant : il n’est ni approuvé ni soutenu par Cloud Imperium Games. Il utilise le service de télémétrie officiel du jeu (Star Citizen SDK).'),
      h('p', { class: 'small muted' }, 'Tes données de jeu restent sur ton ordinateur : elles sont lues en local, affichées ici et dans le HUD, et ne sont envoyées à aucun serveur (ni ATERRE, ni un tiers). Quand tu utilises le bouton « Mon vaisseau actuel » de Trade Route, seul ce que tu valides toi-même dans le formulaire est envoyé pour calculer la route. La passphrase est stockée dans le Gestionnaire d’identification de Windows ; « Oublier la passphrase » la supprime.'),
      h('p', { class: 'small muted' }, 'Star Citizen® est une marque de Cloud Imperium Rights LLC. La télémétrie ne lit aucun fichier du jeu et aucune action n’est automatique : elles ne partent que sur ton clic. (Le module « Traduction & Cache », séparé, écrit dans le dossier du jeu uniquement quand tu le demandes.)'),
      h('div', { class: 'toolbar' }, extLink('Support et contact ↗', SUPPORT_URL))),
  );

  let actions: TelAction[] = [];
  const drawActions = () => {
    clear(actionsList);
    const f = norm(actionFilter.value);
    const rows = actions.filter((a) => !f || norm(`${a.name} ${a.category}`).includes(f));
    if (!actions.length) { actionsMsg.textContent = 'Aucune action disponible : active « Game Telemetry Actions » dans le jeu, puis reconnecte-toi.'; return; }
    actionsMsg.textContent = `${rows.length} action${rows.length > 1 ? 's' : ''} sur ${actions.length}`;
    const byCat = new Map<string, TelAction[]>();
    for (const a of rows) byCat.set(a.category || 'Autres', [...(byCat.get(a.category || 'Autres') ?? []), a]);
    for (const [cat, list] of [...byCat.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'))) {
      const group = h('div', { class: 'timer-group' }, h('h4', {}, cat));
      for (const a of list) {
        group.append(h('button', { class: 'btn small', type: 'button', onclick: async () => {
          try { const r = await Tel.trigger(a.name); actionsMsg.textContent = `${a.name} : ${r}`; } catch (e) { actionsMsg.textContent = `${a.name} : ${String(e)}`; }
        } }, a.name));
      }
      actionsList.append(group);
    }
  };
  actionFilter.addEventListener('input', debounce(drawActions, 150));

  let lastCount = -1;
  const paint = async () => {
    const s: TelSnapshot | null = lastTelemetry();
    if (!s) { if (lastPollError) errorLine.textContent = `Liaison avec le cœur de l’app impossible : ${lastPollError}`; return; }
    const [text, cls] = STATUS_TEXT[s.status] ?? STATUS_TEXT.disconnected;
    statusChip.textContent = text; statusChip.className = cls;
    stateLine.textContent = s.game_state ? `${GAME_STATE[s.game_state] ?? s.game_state}${s.game_mode ? ` · ${s.game_mode}` : ''}${s.menu_open ? ' · menu ouvert' : ''}` : '';
    if (lastPollError) errorLine.textContent = `Liaison avec le cœur de l’app impossible : ${lastPollError}`;
    else if (s.status === 'unauthenticated') errorLine.textContent = 'Le jeu a refusé la passphrase (ou elle a été régénérée). Copie-la de nouveau depuis les options du jeu.';
    else if (s.status !== 'connected' && s.error) errorLine.textContent = `Dernière erreur : ${s.error}`;
    else if (s.status === 'connected' || s.status === 'connecting') errorLine.textContent = '';
    clear(liveGrid);
    const keys = ORDER.filter((k) => s.fields[k]);
    if (!keys.length) liveGrid.append(h('p', { class: 'muted small' }, s.status === 'connected' ? 'Connecté, en attente de données (charge une partie).' : 'Aucune donnée pour le moment.'));
    for (const k of keys) liveGrid.append(h('div', { class: 'kv' }, h('span', { class: 'k' }, FIELD_LABELS[k] ?? k), h('b', { class: 'v' }, s.fields[k])));
    const cb = contractBox.lastElementChild as HTMLElement; clear(cb);
    if (s.contract && (s.contract.title || s.contract.objective)) {
      const c = s.contract;
      const parts: (Node | null)[] = [h('b', {}, c.title), c.giver ? h('div', { class: 'muted small' }, c.giver) : null, c.objective ? h('p', {}, c.objective) : null,
        h('div', { class: 'muted small' }, `Objectifs : ${c.done} / ${c.total}${c.ends_at_ms ? ` · fin ${new Date(c.ends_at_ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : ''}`)];
      cb.append(...parts.filter((x): x is Node => x !== null));
    } else cb.append(h('p', { class: 'muted small' }, 'Aucun contrat suivi.'));
    if (s.action_count !== lastCount) { lastCount = s.action_count; actions = s.action_count ? await Tel.actions().catch(() => []) : []; drawActions(); }
  };
  const onTel = () => { if (!document.body.contains(page)) { window.removeEventListener('aterre-telemetry', onTel); return; } void paint(); };
  window.addEventListener('aterre-telemetry', onTel);
  void paint();
}
