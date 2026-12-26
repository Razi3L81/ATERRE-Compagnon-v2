import { invoke } from '@tauri-apps/api/core';
import { checkSite, knownPlugins, moduleFor, purgeCaches } from './site';
import {
  CloseBehavior, KEYS_DEFAULT, ShortcutSettings, getCloseBehavior, loadKeys, saveKeys, setCloseBehavior, shortcutDefs,
} from './prefs';
import { loadOfferedModules, hiddenModules, setHiddenModules } from './modules';
import { AUTO_UPDATE_KEY, appVersion, autoUpdateEnabled, findUpdate, isStorePackage, showUpdateDialog } from './updater';
import { emit, emitTo } from '@tauri-apps/api/event';
import { loadHud2, saveHud2, defaultLayout } from './hud2/model';
import type { HudTheme } from './hud2/model';
import { lsGet } from './util';
import { clear, extLinkSite, h, lsSet, nav, openModal, toast } from './util';

export type SettingsTab = 'general' | 'hud' | 'site';

/** Transforme un appui de touches en chaîne « Ctrl+Alt+F9 » comprise par le système de raccourcis. */
function comboFromEvent(e: KeyboardEvent): string | null {
  if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph'].includes(e.key)) return null;
  let key = '';
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (/^F\d{1,2}$/.test(e.code)) key = e.code;
  else if (/^Numpad\d$/.test(e.code)) key = e.code;
  else if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown', 'Insert'].includes(e.code)) key = e.code;
  else return null;
  const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean) as string[];
  // Touche de fonction (F1…F24) : autorisée seule. Les autres touches exigent Ctrl, Alt, Maj ou Windows.
  if (!mods.length && !/^F\d{1,2}$/.test(key)) return null;
  return [...mods, key].join('+');
}

function keyField(label: string, value: string, onChange: (v: string) => void): HTMLElement {
  const input = h('input', { type: 'text', readonly: true, value, class: 'key-input', 'aria-label': label });
  input.addEventListener('keydown', (e) => {
    e.preventDefault();
    const c = comboFromEvent(e);
    if (c) { input.value = c; onChange(c); }
  });
  return h('label', { class: 'field' }, h('span', {}, label), input);
}

function generalTab(): HTMLElement {
  const wrap = h('div', { class: 'form-stack' });

  /* ----- Application / mises à jour ----- */
  const ver = h('b', {}, '…');
  void appVersion().then((v) => { ver.textContent = v; });
  const upMsg = h('p', { class: 'small muted' }, '');
  const auto = h('input', { type: 'checkbox', checked: autoUpdateEnabled() });
  auto.addEventListener('change', () => lsSet(AUTO_UPDATE_KEY, auto.checked));
  const autoRow = h('label', { class: 'check' }, auto, ' Vérifier automatiquement les mises à jour au lancement');
  wrap.append(h('h4', {}, 'Application'), h('p', { class: 'small' }, 'Version installée : ', ver),
    h('div', { class: 'toolbar' }, h('button', { class: 'btn small primary', type: 'button', onclick: async () => {
      upMsg.className = 'small muted'; upMsg.textContent = 'Recherche en cours…';
      try {
        const u = await findUpdate();
        if (u) { upMsg.textContent = `Version ${u.version} disponible.`; showUpdateDialog(u); }
        else upMsg.textContent = 'Tu as la dernière version.';
      } catch (e) { upMsg.className = 'small error'; upMsg.textContent = `Vérification impossible : ${String(e)}`; }
    } }, 'Rechercher une mise à jour')),
    upMsg,
    autoRow);
  // Version Store : les mises à jour sont gérées par le Microsoft Store, l'option n'a plus de sens.
  void isStorePackage().then((store) => {
    if (store) autoRow.replaceWith(h('p', { class: 'small muted' }, 'Mises à jour gérées automatiquement par le Microsoft Store.'));
  });

  wrap.append(h('h4', {}, 'Quand je ferme la fenêtre'));
  const opts: [CloseBehavior, string, string][] = [
    ['ask', 'Me demander à chaque fois', ''],
    ['tray', 'Réduire dans la zone de notification', 'L’app reste active en arrière-plan (timers, alertes, HUD) avec une icône près de l’horloge.'],
    ['quit', 'Quitter complètement', 'Tout est fermé, y compris le HUD.'],
  ];
  const cur = getCloseBehavior();
  for (const [v, label, help] of opts) {
    const r = h('input', { type: 'radio', name: 'closeb', checked: v === cur });
    r.addEventListener('change', () => setCloseBehavior(v));
    wrap.append(h('label', { class: 'radio' }, r, h('span', {}, h('b', {}, label), help ? h('div', { class: 'muted small' }, help) : null)));
  }
  wrap.append(h('h4', {}, 'Modules affichés'));
  const modBox = h('div', { class: 'form-stack' }, h('p', { class: 'muted small' }, 'Chargement…'));
  wrap.append(modBox);
  void loadOfferedModules().then((list) => {
    clear(modBox);
    modBox.append(h('p', { class: 'muted small' }, 'Ces modules sont proposés par le site ATERRE. Décoche ceux que tu ne veux pas voir dans le menu.'));
    const hidden = new Set(hiddenModules());
    for (const m of list) {
      const c = h('input', { type: 'checkbox', checked: !hidden.has(m.id) });
      c.addEventListener('change', () => { if (c.checked) hidden.delete(m.id); else hidden.add(m.id); setHiddenModules([...hidden]); nav.dispatchEvent(new Event('modules')); });
      modBox.append(h('label', { class: 'check' }, c, ' ', m.label, m.type === 'native' ? '' : h('span', { class: 'muted small' }, m.type === 'frame' ? ' (page web)' : ' (lien)')));
    }
  });
  wrap.append(h('h4', {}, 'Données'));
  wrap.append(
    h('button', { class: 'btn', type: 'button', onclick: () => { purgeCaches(); toast('Copies locales effacées : les données seront rechargées depuis le site.'); } }, 'Actualiser les données du site'),
  );
  return wrap;
}

interface Diag { count: number; poll_count: number; last_ago_ms: number | null; game_running: boolean; game_elevated: boolean | null; self_elevated: boolean | null }

function hudTab(): HTMLElement {
  const wrap = h('div', { class: 'form-stack' });

  /* ----- HUD 2.0 (graphique) ----- */
  const v2wrap = h('div', { class: 'form-stack' });
  const cfg = loadHud2();
  // Chaque changement est diffusé immédiatement à la fenêtre overlay ET aux fenêtres de widgets :
  // les événements ne sont jamais ralentis, contrairement aux sondages d'une fenêtre occluse par le jeu.
  const saveCfg = () => { saveHud2(cfg); void emit('hud2-cfg-changed', {}).catch(() => undefined); };
  const status2 = h('p', { class: 'muted small' });
  const themeSel = h('select', {}, h('option', { value: 'acier', selected: cfg.theme === 'acier' }, 'Acier (militaire, sombre)'), h('option', { value: 'neon', selected: cfg.theme === 'neon' }, 'Néon'));
  themeSel.addEventListener('change', () => { cfg.theme = themeSel.value as HudTheme; saveCfg(); });
  const op2 = h('input', { type: 'range', min: '30', max: '100', value: String(Math.round(cfg.opacity * 100)) });
  op2.addEventListener('input', () => { cfg.opacity = Number(op2.value) / 100; saveCfg(); });
  const monSel = h('select', {}, h('option', { value: '-1', selected: cfg.monitor === -1 }, 'Écran principal'));
  void invoke<{ index: number; name: string; primary: boolean }[]>('list_monitors').then((mons) => {
    for (const m of mons) monSel.append(h('option', { value: String(m.index), selected: cfg.monitor === m.index }, m.name + (m.primary ? ' (principal)' : '')));
  }).catch(() => undefined);
  monSel.addEventListener('change', () => { cfg.monitor = Number(monSel.value); saveCfg(); });
  const og = h('input', { type: 'checkbox', checked: cfg.onlyWhenGame });
  og.addEventListener('change', () => { cfg.onlyWhenGame = og.checked; saveCfg(); });
  const ct2 = h('input', { type: 'checkbox', checked: cfg.clickThrough });
  ct2.addEventListener('change', () => { cfg.clickThrough = ct2.checked; saveCfg(); });
  const persistCfg = () => { saveCfg(); status2.textContent = 'Réglages du HUD 2.0 enregistrés. Affiche le HUD pour les appliquer.'; };
  v2wrap.append(
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn primary small', type: 'button', onclick: async () => {
        try { await invoke('show_overlay_cmd'); await emitTo('overlay', 'hud2-edit', {}); } catch (e) { status2.textContent = String(e); }
      } }, 'Afficher le HUD et l’éditer'),
      h('button', { class: 'btn small', type: 'button', onclick: () => void invoke('toggle_overlay').catch((e) => (status2.textContent = String(e))) }, 'Afficher / masquer le HUD'),
      h('button', { class: 'btn small', type: 'button', onclick: () => { saveHud2(defaultLayout()); void emit('hud2-cfg-changed', {}).catch(() => undefined); status2.textContent = 'Disposition par défaut rétablie.'; } }, 'Disposition par défaut'),
    ),
    h('div', { class: 'toolbar' },
      h('label', { class: 'field' }, h('span', {}, 'Thème'), themeSel),
      h('label', { class: 'field' }, h('span', {}, 'Écran'), monSel),
      h('label', { class: 'field' }, h('span', {}, 'Opacité'), op2),
    ),
    h('label', { class: 'check' }, og, ' N’afficher le HUD que quand Star Citizen est lancé'),
    h('label', { class: 'check' }, ct2, ' Les clics traversent le HUD en jeu (décoche pour cliquer les boutons du HUD : Vault, route…)'),
    h('p', { class: 'muted small' }, 'En mode édition : glisse les widgets (aimantés aux bords et voisins), ajoute-en depuis la palette, clique un widget pour régler sa variante, son champ du catalogue officiel, son échelle et les profils où il apparaît. La télémétrie du jeu doit être connectée pour les valeurs réelles ; sans elle, le HUD reste utilisable pour les timers ATERRE.'),
    status2,
  );
  wrap.append(h('h4', {}, 'HUD — widgets graphiques'), v2wrap);

  const legacy = h('div', { class: 'form-stack' });
  const status = h('p', { class: 'muted small' });

  /* Raccourcis */
  const keys: ShortcutSettings = loadKeys();
  const pending: ShortcutSettings = { ...keys };
  legacy.append(
    h('h4', {}, 'Raccourcis clavier'),
    h('p', { class: 'muted small' }, 'Clique dans un champ puis appuie sur ta combinaison : une touche Ctrl, Alt, Maj ou Windows + une touche, ou simplement une touche de fonction (F1 à F24). Attention : une touche F seule n’est plus transmise au jeu tant que le raccourci est actif. Le Compagnon utilise deux méthodes de détection en parallèle pour fonctionner même quand Star Citizen a le focus.'),
    h('div', { class: 'toolbar' },
      keyField('Afficher / masquer le HUD', keys.toggle, (v) => (pending.toggle = v)),
      keyField('Mode édition du HUD', keys.edit, (v) => (pending.edit = v)),
      keyField('Clics traversants (on/off)', keys.lock, (v) => (pending.lock = v)),
      keyField('Déplacer le HUD', keys.mv, (v) => (pending.mv = v)),
      keyField('Le Vault s’ouvre (lance le timer)', keys.vault, (v) => (pending.vault = v)),
      keyField('Route : étape suivante', keys.route, (v) => (pending.route = v)),
    ),
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn primary small', type: 'button', onclick: async () => {
        try { await invoke('set_shortcuts', { shortcuts: shortcutDefs(pending) }); saveKeys({ ...pending }); status.textContent = 'Raccourcis enregistrés.'; }
        catch (e) { status.textContent = String(e); }
      } }, 'Enregistrer les raccourcis'),
      h('button', { class: 'btn small', type: 'button', onclick: async () => {
        try { await invoke('set_shortcuts', { shortcuts: shortcutDefs(KEYS_DEFAULT) }); saveKeys({ ...KEYS_DEFAULT }); status.textContent = 'Raccourcis par défaut rétablis (rouvre cette fenêtre pour les voir).'; }
        catch (e) { status.textContent = String(e); }
      } }, 'Valeurs par défaut'),
    ),
    status,
  );

  /* Diagnostic : le raccourci ne réagit pas dans Star Citizen */
  const diagOut = h('div', { class: 'small' });
  legacy.append(
    h('h4', {}, 'Le raccourci ne marche pas dans Star Citizen ?'),
    h('p', { class: 'muted small' }, 'Appuie sur ton raccourci du HUD (jeu au premier plan), reviens ici puis clique sur « Diagnostiquer ».'),
    h('button', { class: 'btn small', type: 'button', onclick: async () => {
      clear(diagOut);
      try {
        const d = await invoke<Diag>('hotkey_diag');
        const ago = d.last_ago_ms === null ? 'jamais' : `il y a ${Math.round(d.last_ago_ms / 1000)} s`;
        const total = d.count + d.poll_count;
        const lines: [string, string][] = [[total ? 'ok-text' : 'muted', `Appuis détectés : ${total} (raccourci système : ${d.count} · lecture du clavier : ${d.poll_count}) — dernier : ${ago}.`]];
        if (!d.game_running) lines.push(['muted', 'Star Citizen n’est pas lancé : lance-le puis refais le test.']);
        else if (d.game_elevated === true && d.self_elevated !== true) lines.push(['error', 'Star Citizen est lancé EN ADMINISTRATEUR et pas le Compagnon : Windows ne lui transmet alors aucun raccourci. Solution : clic droit sur le Compagnon → « Exécuter en tant qu’administrateur » (ou lance Star Citizen / le RSI Launcher sans droits administrateur).']);
        else if (d.game_elevated === false || d.game_elevated === null) lines.push(['ok-text', 'Niveaux de privilèges compatibles. Si rien n’est reçu en jeu : vérifie que Star Citizen est en « Fenêtré sans bordure » (pas en plein écran exclusif) et que le raccourci n’est pas déjà pris par une autre application (Discord, overlay, pilote vidéo).']);
        if (total === 0) lines.push(['muted', 'Aucune pression reçue : teste d’abord le raccourci sur le bureau. S’il marche sur le bureau mais pas en jeu, c’est le point précédent (privilèges) ou le mode d’affichage du jeu.']);
        for (const [cls, t] of lines) diagOut.append(h('p', { class: cls }, t));
      } catch (e) { diagOut.append(h('p', { class: 'error' }, String(e))); }
    } }, 'Diagnostiquer'),
    h('button', { class: 'btn small', type: 'button', onclick: async () => {
      if (!window.confirm('Relancer le Compagnon avec les droits administrateur ? Windows va demander une confirmation. Tes réglages sont conservés.')) return;
      try { await invoke('relaunch_as_admin'); } catch (e) { diagOut.append(h('p', { class: 'error' }, String(e))); }
    } }, 'Relancer le Compagnon en administrateur'),
    diagOut,
  );
  wrap.append(legacy);
  return wrap;
}

function siteTab(): HTMLElement {
  const wrap = h('div', { class: 'form-stack' });
  const list = h('div', { class: 'loc-list' });
  const info = h('p', { class: 'muted small' }, 'Vérification du site…');
  const draw = (plugins: ReturnType<typeof knownPlugins>) => {
    clear(list);
    if (!plugins.length) { list.append(h('p', { class: 'muted' }, 'Liste indisponible : installe la version 1.2 (ou plus) du plugin « ATERRE – App Bridge » sur le site.')); return; }
    for (const p of plugins) {
      const mod = moduleFor(p.slug);
      list.append(h('div', { class: 'row-line' }, h('span', {}, h('b', {}, p.name), ' ', h('span', { class: 'muted small' }, `v${p.version}`)),
        mod ? h('span', { class: 'chip ok' }, `Intégré : ${mod}`) : h('span', { class: 'chip' }, 'Pas encore dans l’app')));
    }
  };
  draw(knownPlugins());
  wrap.append(
    h('h4', {}, 'Plugins ATERRE actifs sur le site'),
    h('p', { class: 'muted small' }, 'À chaque lancement, l’app interroge le site. Si un plugin est installé ou mis à jour, les copies locales (Loot, Wikelo, Loaners, prix…) sont rafraîchies automatiquement.'),
    info, list,
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', type: 'button', onclick: async () => {
        info.textContent = 'Vérification du site…';
        const r = await checkSite();
        if (!r) { info.textContent = 'Site injoignable ou plugin App Bridge trop ancien.'; return; }
        draw(r.plugins);
        info.textContent = r.changed ? 'Le site a changé : données rafraîchies.' : 'Tout est à jour.';
      } }, 'Vérifier maintenant'),
      extLinkSite('Ouvrir le site ↗'),
    ),
  );
  void checkSite().then((r) => { if (r) { draw(r.plugins); info.textContent = r.changed ? 'Le site a changé : données rafraîchies.' : 'Tout est à jour.'; } else info.textContent = 'Site injoignable ou plugin App Bridge trop ancien.'; });
  return wrap;
}

export function openSettings(tab: SettingsTab = 'general') {
  const body = h('div', {});
  const tabs = h('nav', { class: 'subtabs' });
  const content = h('div', {});
  body.append(tabs, content);
  let current = tab;
  const draw = () => {
    clear(tabs); clear(content);
    const defs: [SettingsTab, string][] = [['general', 'Général'], ['hud', 'HUD & raccourcis'], ['site', 'Site ATERRE']];
    for (const [id, label] of defs) tabs.append(h('button', { class: `subtab${current === id ? ' active' : ''}`, type: 'button', onclick: () => { current = id; draw(); } }, label));
    content.append(current === 'general' ? generalTab() : current === 'hud' ? hudTab() : siteTab());
  };
  draw();
  openModal('Réglages', body);
}
