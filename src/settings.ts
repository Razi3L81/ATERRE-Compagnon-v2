import { invoke } from '@tauri-apps/api/core';
import { checkSite, knownPlugins, moduleFor, purgeCaches } from './site';
import {
  CloseBehavior, KEYS_DEFAULT, MobiKeysSettings, MOBI_DEFAULT, ShortcutSettings, getCloseBehavior, loadKeys, loadMobiKeys, saveKeys, saveMobiKeys, setCloseBehavior, shortcutDefs,
} from './prefs';
import { loadOfferedModules, hiddenModules, setHiddenModules } from './modules';
import { AUTO_UPDATE_KEY, appVersion, autoUpdateEnabled, findUpdate, isStorePackage, showUpdateDialog } from './updater';
import { emit, emitTo, listen } from '@tauri-apps/api/event';
import { ensureCatalog, getVoicePack, listVoices, loadAlertsCfg, playBeep, setAlertsCfg, setVoicePack, speak, speakLine, stopSpeaking, suggestReadyAlerts, testVoice, AlertOp, AlertsCfg } from './alerts';
import type { TelFieldMeta } from './telemetry';
import { exportHud, HUD2_PRESETS, loadHud2, parseHudExport, saveHud2, defaultLayout, type Hud2 } from './hud2/model';
import type { HudTheme } from './hud2/model';
import { Api, GalleryItem } from './api';
import { lsGet } from './util';
import { clear, extLinkSite, h, lsSet, nav, openExternal, openModal, toast } from './util';
import { secondScreenEnabled, secondScreenLink, setSecondScreenEnabled } from './secondscreen';
import QRCode from 'qrcode';
import { hubEnabled, hubPushActions, hubSetEnabled, hubStatus, hubUrl, type HubStatus } from './hub';
import { openDeckEditor } from './deckeditor';
import { bindsFindDirs, bindsRead, mergeBinds } from './binds';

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

  /* ----- Sauvegarde / restauration des réglages ----- */
  const bakStatus = h('p', { class: 'small muted' });
  const exportBtn = h('button', { class: 'btn small', type: 'button' }, 'Exporter mes réglages');
  exportBtn.addEventListener('click', () => {
    const settings: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('aterre_')) settings[k] = localStorage.getItem(k) ?? '';
    }
    const blob = new Blob([JSON.stringify({ app: 'aterre-compagnon', version: appVersion(), at: new Date().toISOString(), settings }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `aterre-compagnon-reglages-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    bakStatus.textContent = `${Object.keys(settings).length} réglages exportés (HUD, alertes, raccourcis, réputations, timers…). Le passphrase télémétrie n'est jamais inclus.`;
  });
  const importBtn = h('button', { class: 'btn small', type: 'button' }, 'Importer des réglages…');
  const importFile = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  importFile.addEventListener('change', async () => {
    const f = importFile.files?.[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text()) as { app?: string; version?: string; settings?: Record<string, string> };
      if (j.app !== 'aterre-compagnon' || !j.settings || typeof j.settings !== 'object') throw new Error('fichier non reconnu');
      const keys = Object.keys(j.settings).filter((k) => k.startsWith('aterre_'));
      const n = keys.length;
      if (!n) throw new Error('aucun réglage dedans');
      if (!window.confirm(`Ce fichier contient ${n} réglages (version ${j.version ?? '?'}). Les remplacer tous ? La passphrase télémétrie et les jetons ne sont pas touchés.`)) return;
      for (const k of keys) localStorage.setItem(k, String(j.settings[k]));
      bakStatus.textContent = `${n} réglages importés. Relance le compagnon pour que tout s'applique.`;
    } catch (e) { bakStatus.textContent = `Import impossible : ${e instanceof Error ? e.message : String(e)}`; }
  });
  importBtn.addEventListener('click', () => importFile.click());
  wrap.append(
    h('h4', {}, 'Sauvegarde des réglages'),
    h('div', { class: 'toolbar' }, exportBtn, importBtn, importFile),
    bakStatus,
  );

  /* ----- Second écran (téléphone) ----- */
  const ssStatus = h('p', { class: 'small muted' });
  const ssLinkRow = h('div', { class: 'toolbar' });
  const ssQr = h('div', { style: 'display:none; margin-top:8px' }, h('p', { class: 'muted small' }, '📱 Scanne ce QR code avec ton téléphone (appareil photo) pour appairer ta page second écran :'));
  const showQr = (url: string) => {
    void QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: '#0e1216', light: '#ffffff' } })
      .then((img) => {
        ssQr.style.display = '';
        const old = ssQr.querySelector('img');
        if (old) old.remove();
        ssQr.append(h('img', { src: img, alt: 'QR code second écran', style: 'border-radius:8px; padding:6px; background:#fff' }));
      });
  };
  const paintSecondScreen = () => {
    ssLinkRow.textContent = '';
    ssQr.style.display = 'none';
    if (secondScreenEnabled()) {
      ssStatus.textContent = 'Push actif : ta route en cours et My Runs partent vers le site dès qu’elles changent (plugin ATERRE – Second Écran).';
      void secondScreenLink().then((l) => {
        showQr(l.url);
        const code = h('code', { style: 'flex:1; word-break:break-all; font-size:11px' }, l.url);
        const copy = h('button', { class: 'btn small', type: 'button', title: 'En secours : colle le lien sur le téléphone' }, '📋 Lien (secours)');
        copy.addEventListener('click', () => { void navigator.clipboard?.writeText(l.url); copy.textContent = '✔ Copié !'; window.setTimeout(() => { copy.textContent = '📋 Lien (secours)'; }, 1500); });
        const open = h('button', { class: 'btn small', type: 'button' }, 'Ouvrir');
        open.addEventListener('click', () => { void openExternal(l.url); });
        ssLinkRow.append(code, copy, open);
      }).catch((e) => { ssStatus.textContent = `Lien indisponible : ${e instanceof Error ? e.message : String(e)}`; });
      const off = h('button', { class: 'btn small danger', type: 'button', onclick: () => { setSecondScreenEnabled(false); paintSecondScreen(); } }, 'Désactiver le push');
      ssLinkRow.append(off);
    } else {
      ssStatus.textContent = 'Affiche ta route en cours et tes profits sur ton téléphone, sur une page du site ATERRE (plugin Second Écran requis côté site).';
      const on = h('button', { class: 'btn small primary', type: 'button' }, '📱 Appairer mon téléphone (QR code)');
      on.addEventListener('click', () => {
        void secondScreenLink().then((l) => {
          setSecondScreenEnabled(true);
          paintSecondScreen();
          toast('Second écran activé : scanne le QR code avec ton téléphone.');
          void l;
        }).catch((e) => { ssStatus.textContent = `Activation impossible : ${e instanceof Error ? e.message : String(e)}`; });
      });
      ssLinkRow.append(on);
    }
  };
  paintSecondScreen();
  wrap.append(
    h('h4', {}, 'Second écran (téléphone)'),
    ssLinkRow, ssQr, ssStatus,
    h('p', { class: 'muted small' }, 'Le QR code ouvre ta page sur le téléphone (valable pour toujours, re-scannable quand tu veux) ; le lien copié reste disponible en secours. Route étape par étape, actions à faire, timers de l’org et profits — rafraîchis en continu. Les données ne sont visibles qu’avec ton lien personnel.'),
  );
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
      // séparateurs et titres de section : gérés depuis le site, pas masquables ici
      if (m.type === 'separator' || m.type === 'heading') continue;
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
  const themeSel = h('select', {},
    h('option', { value: 'acier', selected: cfg.theme === 'acier' }, 'Acier (militaire, sombre)'),
    h('option', { value: 'neon', selected: cfg.theme === 'neon' }, 'Néon'),
    h('option', { value: 'amber', selected: cfg.theme === 'amber' }, 'Ambre (cockpit minier)'),
    h('option', { value: 'verde', selected: cfg.theme === 'verde' }, 'Vert radar'),
    h('option', { value: 'violet', selected: cfg.theme === 'violet' }, 'Violet (XenoThreat)'),
    h('option', { value: 'neige', selected: cfg.theme === 'neige' }, 'Neige (clair)'),
  );
  themeSel.addEventListener('change', () => { cfg.theme = themeSel.value as HudTheme; saveCfg(); });
  // Presets : dispositions prêtes par situation de jeu
  const presetSel = h('select', {}, h('option', { value: '' }, '— Choisir un preset —'),
    ...HUD2_PRESETS.map((p) => h('option', { value: p.id }, p.label)));
  presetSel.addEventListener('change', () => {
    const p = HUD2_PRESETS.find((x) => x.id === presetSel.value);
    if (!p) return;
    if (!window.confirm(`Remplacer ton HUD actuel par le preset « ${p.label} » ? (tes widgets actuels seront remplacés)`)) { presetSel.value = ''; return; }
    const next = p.make();
    cfg.theme = next.theme; cfg.widgets = next.widgets;
    themeSel.value = cfg.theme;
    saveCfg();
    presetSel.value = '';
    status2.textContent = `Preset « ${p.label} » appliqué — affiche le HUD pour le voir.`;
  });
  // Export / partage fichier
  const expBtn = h('button', { class: 'btn small', type: 'button' }, '⇩ Exporter mon HUD');
  expBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(exportHud(loadHud2()), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hud-aterre-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });
  const impBtn = h('button', { class: 'btn small', type: 'button' }, '⇧ Importer un HUD…');
  const impFile = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  impFile.addEventListener('change', async () => {
    const f = impFile.files?.[0];
    if (!f) return;
    try {
      const hud = parseHudExport(await f.text());
      if (!window.confirm(`Installer le HUD « ${f.name} » ? (remplace ton HUD actuel)`)) return;
      saveHud2(hud);
      void emit('hud2-cfg-changed', {}).catch(() => undefined);
      status2.textContent = 'HUD importé — affiche-le pour le voir.';
    } catch (e) { status2.textContent = `Import impossible : ${e instanceof Error ? e.message : String(e)}`; }
    impFile.value = '';
  });
  impBtn.addEventListener('click', () => impFile.click());
  // Galerie du site : parcourir et installer les HUD de l'organisation
  const galBtn = h('button', { class: 'btn small primary', type: 'button' }, '★ Galerie ATERRE');
  galBtn.addEventListener('click', () => void openGallery());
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
      h('label', { class: 'field' }, h('span', {}, 'Preset'), presetSel),
      h('label', { class: 'field' }, h('span', {}, 'Thème'), themeSel),
      h('label', { class: 'field' }, h('span', {}, 'Écran'), monSel),
      h('label', { class: 'field' }, h('span', {}, 'Opacité'), op2),
    ),
    h('div', { class: 'toolbar' }, expBtn, impBtn, galBtn, impFile),
    h('p', { class: 'muted small' }, 'Carte pour tes streams (OBS) : source « Navigateur » avec l’URL ', h('code', {}, 'http://127.0.0.1:2943/'), ' — vaisseau, boucliers, coque, carburant et quantum en direct, poussés par le Compagnon. Le fond de la page est déjà transparent (garde le CSS par défaut d’OBS), la carte se pose sur ton stream telle quelle.'),
    h('label', { class: 'check' }, og, ' N’afficher le HUD que quand Star Citizen est lancé'),
    h('label', { class: 'check' }, ct2, ' Les clics traversent le HUD en jeu (décoche pour cliquer les boutons du HUD : Vault, route…)'),
    h('p', { class: 'muted small' }, 'En mode édition : glisse les widgets (aimantés aux bords et voisins), ajoute-en depuis la palette, clique un widget pour régler sa variante, son champ du catalogue officiel, son échelle et les profils où il apparaît. La télémétrie du jeu doit être connectée pour les valeurs réelles ; sans elle, le HUD reste utilisable pour les timers ATERRE.'),
    status2,
  );
  wrap.append(h('h4', {}, 'HUD — widgets graphiques'), v2wrap);

  /* ----- Cockpit cliquable (Phase A : lecture des binds du jeu) ----- */
  const cwrap = h('div', { class: 'form-stack' });
  const cStatus = h('p', { class: 'small muted' });
  const dirSel = h('select', {});
  const fileSel = h('select', {});
  const searchIn = h('input', { type: 'search', style: 'flex:1', placeholder: 'Chercher une action (ex : eject, shields, quantum…)' }) as HTMLInputElement;
  const resultList = h('div', { style: 'max-height:240px; overflow:auto; font-size:12px' });
  let bindSet: Awaited<ReturnType<typeof bindsRead>> | null = null;

  const paintResults = () => {
    if (!bindSet) return;
    const f = fileSel.value || null;
    const q = searchIn.value.trim().toLowerCase();
    const merged = mergeBinds(bindSet.files, f);
    const rows: HTMLElement[] = [];
    let nPerso = 0;
    for (const b of merged) {
      if (q && !b.action.toLowerCase().includes(q) && !b.label.toLowerCase().includes(q) && !b.map.toLowerCase().includes(q)) continue;
      if (b.source === 'perso') nPerso++;
      rows.push(h('div', { style: 'display:flex; gap:10px; padding:2px 0; border-bottom:1px solid var(--border); align-items:baseline' },
        h('span', { style: 'flex:1; font-family:var(--mono,monospace)' }, `${b.map} · ${b.action}`),
        h('b', { style: `min-width:130px; color:${b.source === 'perso' ? 'var(--ok,#4cc38a)' : 'inherit'}` }, b.label),
        b.source === 'perso'
          ? h('span', { style: 'min-width:170px; font-size:10px; color:var(--ok,#4cc38a)' }, `✎ perso — ${b.file}`)
          : h('span', { class: 'muted', style: 'min-width:170px; font-size:10px' }, 'défaut du jeu')));
    }
    resultList.textContent = '';
    resultList.append(...rows.slice(0, 200));
    if (!rows.length) resultList.append(h('p', { class: 'muted small' }, 'Aucun résultat.'));
    cStatus.textContent = `${merged.length} actions · ${nPerso} touche(s) perso · affiche ${Math.min(rows.length, 200)} résultats`;
  };

  const loadDir = (dir: string, force = false, quiet = false) => {
    if (!quiet) cStatus.textContent = 'Lecture des binds…';
    void bindsRead(dir, force).then((set) => {
      bindSet = set;
      lsSet('aterre_binds_dir', dir);
      fileSel.textContent = '';
      fileSel.append(h('option', { value: '' }, '— Tous les profils (recommandé) —'));
      for (const file of set.files) {
        fileSel.append(h('option', { value: file.file }, `${file.file} — profil « ${file.profile || 'sans nom'} » (${file.total})`));
      }
      const savedFile = lsGet<string>('aterre_binds_file', '');
      if (savedFile && set.files.some((file) => file.file === savedFile)) fileSel.value = savedFile;
      paintResults();
      // Hub mobile actif : recalculer le catalogue cockpit avec les nouveaux binds.
      if (hubEnabled()) void hubPushActions().catch(() => undefined);
    }).catch((e) => { cStatus.textContent = `Lecture impossible : ${e instanceof Error ? e.message : String(e)}`; });
  };

  const detectBtn = h('button', { class: 'btn small', type: 'button' }, '🔎 Détecter / rafraîchir');
  const detect = (auto = false) => {
    if (!auto) cStatus.textContent = 'Recherche du dossier de mappings…';
    void bindsFindDirs().then((dirs) => {
      if (!dirs.length) { cStatus.textContent = 'Aucun dossier StarCitizen\…\controls\mappings trouvé (vérifie que le jeu a tourné au moins une fois).'; return; }
      dirSel.textContent = '';
      for (const d of dirs) dirSel.append(h('option', { value: d }, d));
      const saved = lsGet<string>('aterre_binds_dir', '');
      if (saved && dirs.includes(saved)) dirSel.value = saved;
      loadDir(dirSel.value, !auto, auto);
    }).catch((e) => { cStatus.textContent = `Détection impossible : ${e instanceof Error ? e.message : String(e)}`; });
  };
  detectBtn.addEventListener('click', () => detect(false));
  // Restauration automatique : le dossier mémorisé est rechargé (et les binds mis en cache) sans clic.
  if (lsGet<string>('aterre_binds_dir', '')) detect(true);
  dirSel.addEventListener('change', () => loadDir(dirSel.value));
  fileSel.addEventListener('change', () => { lsSet('aterre_binds_file', fileSel.value); paintResults(); });
  searchIn.addEventListener('input', () => paintResults());

  cwrap.append(
    h('div', { class: 'toolbar' }, detectBtn, h('label', { class: 'field' }, h('span', {}, 'Dossier'), dirSel)),
    h('div', { class: 'toolbar' }, h('label', { class: 'field' }, h('span', {}, 'Profil'), fileSel)),
    h('div', { class: 'toolbar' }, searchIn),
    resultList, cStatus,
    h('p', { class: 'muted small' }, 'Phase A du cockpit cliquable : le Compagnon lit tes profils de touches (deux formats reconnus : ActionMaps 4.x et anciens profils). Ça servira aux widgets cliquables (Phase B) pour envoyer la bonne touche. Aucune modification n’est faite aux fichiers du jeu.'),
  );
  wrap.append(h('h4', {}, 'Cockpit cliquable — vérification des binds'), cwrap);

  /* ----- Alertes vocales & sons ----- */
  const awrap = h('div', { class: 'form-stack' });
  const acfg = loadAlertsCfg();
  const saveA = () => setAlertsCfg(acfg);
  const voiceChk = h('input', { type: 'checkbox', checked: acfg.voice });
  voiceChk.addEventListener('change', () => { acfg.voice = voiceChk.checked; saveA(); if (!acfg.voice) stopSpeaking(); });
  const landingChk = h('input', { type: 'checkbox', checked: acfg.landing });
  landingChk.addEventListener('change', () => { acfg.landing = landingChk.checked; saveA(); });
  // Voix : françaises en premier, autres langues (anglais…) après
  const voiceSel = h('select', {});
  const fillVoices = () => {
    const { fr, others } = listVoices();
    voiceSel.replaceChildren();
    if (!fr.length && !others.length) { voiceSel.append(h('option', {}, 'Aucune voix installée')); return; }
    if (fr.length) voiceSel.append(h('option', { value: '', selected: !acfg.voiceURI }, '— Voix française automatique —'));
    for (const v of fr) voiceSel.append(h('option', { value: v.voiceURI, selected: acfg.voiceURI === v.voiceURI }, `🇫🇷 ${v.name} (${v.lang})`));
    if (fr.length && others.length) voiceSel.append(h('option', { disabled: true }, '— Autres langues —'));
    for (const v of others) voiceSel.append(h('option', { value: v.voiceURI, selected: acfg.voiceURI === v.voiceURI }, `${v.name} (${v.lang})`));
  };
  fillVoices();
  if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = fillVoices;
  voiceSel.addEventListener('change', () => { acfg.voiceURI = voiceSel.value || null; saveA(); });
  const rateIn = h('input', { type: 'range', min: '60', max: '160', value: String(Math.round((acfg.rate || 1) * 100)) });
  rateIn.addEventListener('change', () => { acfg.rate = Number(rateIn.value) / 100; saveA(); });
  const volIn = h('input', { type: 'range', min: '10', max: '100', value: String(Math.round((acfg.volume ?? 1) * 100)) });
  volIn.addEventListener('change', () => { acfg.volume = Number(volIn.value) / 100; saveA(); });
  const aStatus = h('span', { class: 'muted small' });
  // Pack de voix pré-générées (Azure) : prioritaire sur la voix système
  const packStatus = h('span');
  const packBadge = h('span', { style: 'display:none; padding:2px 10px; border-radius:999px; font-size:12px; font-weight:600; background:#12301f; color:#6fe28a; border:1px solid #2c5c3f; align-self:center' });
  const refreshPackStatus = () => {
    const p = getVoicePack();
    if (p) {
      packStatus.textContent = `🎙 Pack « ${p.name} » actif — ${Object.keys(p.lines).length} répliques. Les répliques du pack sont jouées en audio ; la voix choisie ci-dessus ne sert qu'aux alertes personnalisées.`;
      packBadge.style.display = '';
      packBadge.textContent = `🎙 ${p.name} — ${Object.keys(p.lines).length} répliques`;
      packBadge.title = `Pack actif (${p.voice}) : les répliques correspondantes sont jouées en audio.`;
    } else {
      packStatus.textContent = 'Aucun pack : la voix système est utilisée.';
      packBadge.style.display = 'none';
    }
  };
  const packBtn = h('button', { class: 'btn small', type: 'button' }, 'Retirer le pack');
  packBtn.addEventListener('click', () => { setVoicePack(null); refreshPackStatus(); });
  const importPack = h('button', { class: 'btn small', type: 'button' }, '⇧ Importer un pack de voix…');
  const importPackSite = h('button', { class: 'btn small', type: 'button', title: 'Packs publiés sur le site ATERRE' }, '⇩ Depuis le site');
  importPackSite.addEventListener('click', () => {
    importPackSite.disabled = true;
    void Api.voicePacks().then((packs) => {
      importPackSite.disabled = false;
      if (!packs.length) { toast('Aucun pack de voix publié sur le site pour le moment.'); return; }
      const list = h('div', { class: 'form-stack' });
      for (const p of packs) {
        const row = h('button', { class: 'btn', type: 'button', style: 'text-align:left; display:block; width:100%' },
          h('b', {}, p.name), h('div', { class: 'muted small' }, `${p.voice} — ${p.count} répliques${p.at ? ' · ' + p.at.slice(0, 10) : ''}`));
        row.addEventListener('click', () => {
          modal.close();
          void Api.voicePack(p.id).then((j) => {
            const n = Object.keys(j.lines ?? {}).length;
            if (!n) { toast('Ce pack est vide.'); return; }
            if (!window.confirm(`Installer le pack « ${j.name} » (${j.voice} — ${n} répliques) depuis le site ?`)) return;
            setVoicePack({ name: j.name, voice: j.voice ?? '?', lines: j.lines ?? {} });
            refreshPackStatus();
            speakLine(Object.keys(getVoicePack()!.lines)[0], 'Pack de voix installé.', true);
          }).catch((e) => toast(`Échec du téléchargement : ${e instanceof Error ? e.message : String(e)}`));
        });
        list.append(row);
      }
      const modal = openModal('Packs de voix ATERRE — choisis-en un', list);
    }).catch((e) => {
      importPackSite.disabled = false;
      toast(`Site injoignable : ${e instanceof Error ? e.message : String(e)}`);
    });
  });
  const importPackFile = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
  importPackFile.addEventListener('change', async () => {
    const f = importPackFile.files?.[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text()) as { name?: string; voice?: string; lines?: Record<string, string> };
      const n = Object.keys(j.lines ?? {}).length;
      if (!n) throw new Error('aucune réplique dans ce fichier');
      if (!window.confirm(`Installer le pack « ${j.name ?? f.name} » (${j.voice ?? '?'} — ${n} répliques) ?`)) return;
      setVoicePack({ name: j.name ?? f.name.replace(/\.json$/i, ''), voice: j.voice ?? '?', lines: j.lines ?? {} });
      refreshPackStatus();
      speakLine(Object.keys(getVoicePack()!.lines)[0], 'Pack de voix installé.', true);
    } catch (e) { window.alert(`Pack invalide : ${e instanceof Error ? e.message : String(e)}`); }
    importPackFile.value = '';
  });
  importPack.addEventListener('click', () => importPackFile.click());
  refreshPackStatus();
  // Lignes d'alerte : champ, condition, message, son, activation
  const ruleRows = h('div', { class: 'form-stack' });
  const OPS: [AlertOp, string][] = [['below', 'passe sous'], ['above', 'dépasse'], ['on', 's’allume'], ['off', 's’éteint']];
  let catalog: TelFieldMeta[] | null = null;
  const fieldLabel = (id: string): string => catalog?.find((f) => f.id === id)?.long_label ?? catalog?.find((f) => f.id === id)?.label ?? id;
  const drawRules = () => {
    clear(ruleRows);
    if (!acfg.rules.length) ruleRows.append(h('p', { class: 'muted small' }, 'Aucune alerte. Ajoute-les une à une, ou pars des alertes prêtes (boucliers, coque, carburant, missiles, oxygène).'));
    for (const r of acfg.rules) {
      const row = h('div', { class: 'toolbar', style: 'align-items:center;gap:8px' });
      const en = h('input', { type: 'checkbox', checked: r.enabled, title: 'Activée' });
      en.addEventListener('change', () => { r.enabled = en.checked; saveA(); });
      const fSel = h('select', { style: 'max-width:190px' });
      if (catalog) {
        for (const f of [...catalog].sort((a, b) => (a.long_label ?? a.id).localeCompare(b.long_label ?? b.id, 'fr')))
          fSel.append(h('option', { value: f.id, selected: f.id === r.field }, f.long_label || f.label || f.id));
      } else fSel.append(h('option', {}, r.field));
      fSel.addEventListener('change', () => { r.field = fSel.value; saveA(); drawRules(); });
      const opSel = h('select', {});
      for (const [op, lab] of OPS) opSel.append(h('option', { value: op, selected: r.op === op }, lab));
      opSel.addEventListener('change', () => { r.op = opSel.value as AlertOp; saveA(); drawRules(); });
      const isRatio = (catalog?.find((f) => f.id === r.field)?.kind ?? 'ratio') === 'ratio';
      const thr = h('input', { type: 'number', style: 'width:76px', value: r.threshold === null ? '' : String(isRatio ? Math.round(r.threshold * 100) : r.threshold), step: isRatio ? '5' : 'any' });
      thr.addEventListener('change', () => {
        const v = Number(thr.value);
        r.threshold = Number.isFinite(v) && thr.value !== '' ? (isRatio ? v / 100 : v) : null;
        saveA();
      });
      const msg = h('input', { type: 'text', style: 'flex:1;min-width:150px', value: r.message, placeholder: 'Phrase annoncée' });
      msg.addEventListener('change', () => { r.message = msg.value; saveA(); });
      const snd = h('input', { type: 'checkbox', checked: r.sound, title: 'Bip sonore' });
      snd.addEventListener('change', () => { r.sound = snd.checked; saveA(); });
      const test = h('button', { class: 'btn small', type: 'button', title: 'Tester cette alerte' }, '▶');
      test.addEventListener('click', () => { if (r.sound) playBeep(); if (r.voice) speakLine(r.id, r.message, true); });
      const del = h('button', { class: 'btn small', type: 'button', title: 'Supprimer' }, '✕');
      del.addEventListener('click', () => { acfg.rules = acfg.rules.filter((x) => x !== r); saveA(); drawRules(); });
      row.append(en, fSel, opSel, ...(r.op === 'on' || r.op === 'off' ? [] : [thr]), msg, h('label', { class: 'check', title: 'Bip sonore' }, snd), test, del);
      ruleRows.append(row);
    }
  };
  const addRow = h('button', { class: 'btn small', type: 'button' }, '＋ Alerte personnalisée');
  addRow.addEventListener('click', () => {
    acfg.rules.push({ id: `c-${Date.now()}`, field: catalog?.[0]?.id ?? 'shields', op: 'below', threshold: 0.25, message: 'Alerte', voice: true, sound: false, cooldownMs: 30_000, enabled: true });
    saveA(); drawRules();
  });
  const readyRow = h('button', { class: 'btn small primary', type: 'button' }, '⚡ Ajouter les alertes prêtes');
  readyRow.addEventListener('click', () => {
    if (!catalog) { aStatus.textContent = 'Catalogue pas encore chargé — réessaie dans un instant.'; return; }
    const ready = suggestReadyAlerts(catalog);
    let added = 0;
    for (const r of ready) if (!acfg.rules.some((x) => x.field === r.field && x.op === r.op && x.threshold === r.threshold)) { acfg.rules.push(r); added++; }
    saveA(); drawRules();
    aStatus.textContent = added ? `${added} alerte(s) prête(s) ajoutée(s).` : 'Les alertes prêtes sont déjà toutes là.';
  });
  void ensureCatalog().then((c) => { catalog = c; drawRules(); }).catch(() => drawRules());
  drawRules();
  awrap.append(
    h('label', { class: 'check' }, voiceChk, ' Activer le vocal et les sons (désactivé par défaut) — uniquement en jeu, quand la télémétrie est connectée'),
    h('label', { class: 'check' }, landingChk, ' Annonces d’atterrissage : altitude de 100 m à 5 m, « vérifie le train », « trop vite », « posé »'),
    h('div', { class: 'toolbar' },
      h('label', { class: 'field' }, h('span', {}, 'Voix'), voiceSel),
      packBadge,
      h('label', { class: 'field' }, h('span', {}, 'Vitesse'), rateIn),
      h('label', { class: 'field' }, h('span', {}, 'Volume'), volIn),
      h('button', { class: 'btn small', type: 'button', onclick: () => testVoice() }, 'Tester la voix'),
      packBtn, importPack, importPackSite, importPackFile,
    ),
    h('p', { class: 'muted small' }, packStatus, ' Sans pack, les voix françaises de ton système sont proposées en premier. Pour une voix de qualité supérieure et identique chez tous les membres : génère un pack de voix avec ', h('code', {}, 'scripts\\gen-voices-omnivoice.ps1'), ' (local, ta GPU) ou ', h('code', {}, 'scripts\\gen-voices-azure.ps1'), ' (Azure TTS, gratuit jusqu’à 500 k caractères/mois), puis importe-le ici — les répliques du pack sont jouées en fichiers audio, la voix système prend le relais pour le reste.'),
    ruleRows,
    h('div', { class: 'toolbar' }, addRow, readyRow, aStatus),
  );
  wrap.append(h('h4', {}, 'Alertes & voix'), awrap);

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

  /* Mobiglas : touches d'ouverture/fermeture, masquage automatique du HUD */
  const mobiPending: MobiKeysSettings = (() => { const m = loadMobiKeys(); return { kb: [...m.kb].filter(Boolean), pad: [...m.pad] }; })(); // filtre les anciens chips vides
  const mobiList = h('div', { class: 'chips' });
  const mobiStatus = h('span', { class: 'muted small' }, '');
  const persistMobi = () => { saveMobiKeys(mobiPending); void invoke('set_mobi_keys', { cfg: mobiPending }).catch((e) => { mobiStatus.textContent = String(e); }); };
  let mobiCapture: 'kb' | 'pad' | null = null;
  let mobiUnlistenPad: (() => void) | null = null;
  let kbCaptureHandler: ((e: KeyboardEvent) => void) | null = null;
  const disarmMobi = () => {
    if (mobiUnlistenPad) { mobiUnlistenPad(); mobiUnlistenPad = null; }
    if (kbCaptureHandler) { window.removeEventListener('keydown', kbCaptureHandler, true); kbCaptureHandler = null; }
    void invoke('set_mobi_capture', { active: false }).catch(() => undefined);
    mobiCapture = null;
    armKb.textContent = '＋ Écouter une touche clavier';
    armPad.textContent = '＋ Écouter un bouton manette / joystick';
  };
  const renderMobiList = () => {
    clear(mobiList);
    if (!mobiPending.kb.length && !mobiPending.pad.length) mobiList.append(h('span', { class: 'muted small' }, 'Aucune touche écoutée — le HUD ne se masquera jamais automatiquement.'));
    for (const k of mobiPending.kb) mobiList.append(h('button', { class: 'chip-btn', type: 'button', title: 'Retirer', onclick: () => { mobiPending.kb = mobiPending.kb.filter((x) => x !== k); renderMobiList(); persistMobi(); } }, `${k} ×`));
    for (const p of mobiPending.pad) mobiList.append(h('button', { class: 'chip-btn', type: 'button', title: 'Retirer', onclick: () => { mobiPending.pad = mobiPending.pad.filter((x) => x !== p); renderMobiList(); persistMobi(); } }, `🎮 ${p} ×`));
  };
  const armKb = h('button', { class: 'btn small', type: 'button' });
  const armPad = h('button', { class: 'btn small', type: 'button' });
  armKb.textContent = '＋ Écouter une touche clavier';
  armPad.textContent = '＋ Écouter un bouton manette / joystick';
  armKb.addEventListener('click', () => {
    if (mobiCapture) { disarmMobi(); return; }
    disarmMobi();
    mobiCapture = 'kb';
    void invoke('set_mobi_capture', { active: true }).catch(() => undefined);
    armKb.textContent = '⌨ Appuie sur une touche… (reclique ici pour annuler)';
    kbCaptureHandler = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (['Control', 'Alt', 'Shift', 'Meta', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified'].includes(e.key)) return;
      let k = e.key === ' ' ? 'Space' : e.key;
      // Lettres et chiffres : toujours depuis e.code (touche physique), sinon surprises :
      // - trancher e.key au lieu de e.code donnait une chaîne vide (chip vide pour I, O…)
      // - en AZERTY, e.key des chiffres est « & », « é »… au lieu de 1, 2…
      if (/^Key[A-Z]$/.test(e.code)) k = e.code.slice(3);
      else if (/^Digit\d$/.test(e.code)) k = e.code.slice(5);
      if (!k) { mobiStatus.textContent = 'Touche non reconnue, réessaie.'; return; }
      if (!mobiPending.kb.includes(k)) mobiPending.kb.push(k);
      disarmMobi();
      renderMobiList(); persistMobi();
      mobiStatus.textContent = `« ${k} » ajoutée.`;
    };
    window.addEventListener('keydown', kbCaptureHandler, true);
  });
  armPad.addEventListener('click', () => {
    if (mobiCapture) { disarmMobi(); return; }
    disarmMobi();
    mobiCapture = 'pad';
    void invoke('set_mobi_capture', { active: true }).catch(() => undefined);
    armPad.textContent = '🎮 Appuie sur un bouton de ta manette / ton joystick… (reclique ici pour annuler)';
    mobiStatus.textContent = 'Bouge un stick ou appuie sur un bouton de la manette (elle doit être allumée).';
    void listen<string>('mobi-pad', (e) => {
      if (mobiCapture !== 'pad' || !e.payload || e.payload === 'Unknown') return;
      if (!mobiPending.pad.includes(e.payload)) mobiPending.pad.push(e.payload);
      disarmMobi();
      renderMobiList(); persistMobi();
      mobiStatus.textContent = `Bouton « ${e.payload} » ajouté.`;
    }).then((u) => { mobiUnlistenPad = u; }).catch(() => undefined);
  });
  renderMobiList();
  legacy.append(
    h('h4', {}, 'Masquage automatique du HUD (mobiglas)'),
    h('p', { class: 'muted small' }, 'Quand Star Citizen est au premier plan, le HUD se masque à l’ouverture du mobiglas et réapparaît à sa fermeture. Par défaut : F1, F2 et F11 ouvrent/ferment, Échap ferme. Si tu as changé ces touches dans ton layout Star Citizen, adapte la liste ici. Tu peux aussi assigner un bouton de manette ou de joystick (XInput et compatibles) qui bascule le mobiglas : clique sur « Écouter un bouton » puis appuie sur le bouton voulu.'),
    mobiList,
    h('div', { class: 'toolbar' }, armKb, armPad,
      h('button', { class: 'btn small', type: 'button', onclick: () => { disarmMobi(); mobiPending.kb = [...MOBI_DEFAULT.kb]; mobiPending.pad = []; renderMobiList(); persistMobi(); mobiStatus.textContent = 'Touches par défaut rétablies (F1, F2, F11, Échap).'; } }, 'Valeurs par défaut'),
      mobiStatus),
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

  /* Diagnostic manette / joystick : le Compagnon voit-il le périphérique ? */
  const padOut = h('div', { class: 'small' });
  const padLast = h('p', { class: 'muted small' }, 'Aucun bouton reçu pour le moment.');
  void listen<string>('mobi-pad', (e) => {
    if (!e.payload || e.payload === 'Unknown') return;
    padLast.className = 'ok-text small';
    padLast.textContent = `Dernier bouton reçu : ${e.payload} — le Compagnon capte bien ta manette.`;
  }).catch(() => undefined);
  legacy.append(
    h('h4', {}, 'Manette / joystick non détectée ?'),
    h('p', { class: 'muted small' }, 'Branche ta manette, clique sur « Diagnostiquer la manette » puis appuie sur quelques boutons : le Compagnon te dit s’il la voit et quels boutons il reçoit.'),
    h('button', { class: 'btn small', type: 'button', onclick: async () => {
      clear(padOut);
      try {
        const d = await invoke<{ init_ok: boolean; init_err: string | null; gamepads: { id: number; name: string }[] }>('pad_diag');
        padOut.append(h('p', { class: d.init_ok ? 'ok-text' : 'error' },
          d.init_ok ? 'Module manette démarré.' : `Échec du module manette : ${d.init_err ?? 'raison inconnue'}`));
        const pads = d.gamepads.map((p) => `${p.name} (#${p.id})`);
        if (pads.length) padOut.append(h('p', { class: 'ok-text' }, `Manette(s) détectée(s) par le Compagnon : ${pads.join(', ')}.`));
        else padOut.append(h('p', { class: 'muted' }, 'Aucune manette détectée par le Compagnon. Si Windows la voit : elle utilise probablement un mode DirectInput seul (manette PlayStation sans Steam, HOTAS, volants anciens) que le Compagnon ne sait pas lire. Essaie en la branchant en USB, en passant par Steam (Steam Input la traduit en XInput), ou avec une manette compatible XInput (Xbox).'));
      } catch (e) { padOut.append(h('p', { class: 'error' }, String(e))); }
    } }, 'Diagnostiquer la manette'),
    padLast,
    padOut,
  );

  /* Tableau de bord mobile (hub Wi-Fi, style auxhud) : télémétrie + commandes sur le téléphone */
  const hubWrap = h('div', { class: 'form-stack' });
  const hubOut = h('div', { class: 'small' });
  const paintHub = (st: HubStatus) => {
    clear(hubOut);
    if (!st.enabled) {
      hubOut.append(h('p', { class: 'muted small' }, 'Hub désactivé.'));
      return;
    }
    const url = hubUrl(st);
    hubOut.append(h('p', { class: 'ok-text small' }, `Hub actif sur le réseau local — code d'appairage : `, h('b', { style: 'font-size:18px;letter-spacing:.2em' }, st.code)));
    if (url) {
      hubOut.append(h('p', { class: 'small' }, 'Sur ton mobile (même Wi-Fi) : ', h('b', {}, url)));
      void QRCode.toDataURL(url, { width: 180, margin: 1 }).then((img) => {
        hubOut.append(h('img', { src: img, alt: 'QR code hub mobile', style: 'border-radius:8px;padding:6px;background:#fff' }));
      }).catch(() => undefined);
    } else {
      hubOut.append(h('p', { class: 'error small' }, 'IP locale introuvable : vérifie ta connexion réseau.'));
    }
    hubOut.append(h('p', { class: 'muted small' }, `${st.paired_count} écran(s) appairé(s) · ${st.action_count} action(s) au catalogue. Le code change à chaque activation.`));
    // Diagnostic actions : le catalogue est-il vide ? les touches partent-elles ?
    if (st.action_count === 0) {
      hubOut.append(h('p', { class: 'error small' }, 'Catalogue d\u2019actions vide : règle d\u2019abord le dossier de binds (section Cockpit ci-dessus), puis re-désactive/ré-active le hub.'));
    }
    if (st.recent_actions.length) {
      hubOut.append(h('p', { class: 'muted small', style: 'margin-bottom:4px' }, 'Dernières actions reçues du mobile :'));
      for (const line of st.recent_actions.slice().reverse()) hubOut.append(h('p', { class: 'small', style: 'font-family:monospace;margin:1px 0' }, line));
    }
  };
  const hubBtn = h('button', { class: 'btn small', type: 'button' }, hubEnabled() ? 'Désactiver le hub mobile' : 'Activer le hub mobile');
  const hubRefresh = h('button', { class: 'btn small', type: 'button' }, '↻ Rafraîchir le diagnostic');
  hubRefresh.addEventListener('click', () => { void hubStatus().then(paintHub).catch(() => undefined); });
  hubBtn.addEventListener('click', () => {
    void (async () => {
      const on = !hubEnabled();
      try {
        if (on) await hubPushActions(); // catalogue cockpit avant activation
        const st = await hubSetEnabled(on);
        hubBtn.textContent = on ? 'Désactiver le hub mobile' : 'Activer le hub mobile';
        paintHub(st);
        if (on) toast('Hub mobile activé : scanne le QR code ou tape l’URL sur ton téléphone.');
      } catch (e) { toast(`Hub mobile : ${e}`, 8000); }
    })();
  });
  hubWrap.append(
    h('h4', {}, 'Tableau de bord mobile'),
    h('p', { class: 'muted small' }, 'Transforme ton téléphone ou ta tablette en écran de cockpit déporté : boucliers, coque, carburant, vitesse en direct + boutons d’actions (train, lumières, portes…) déclenchées via le SDK du jeu. Même Wi-Fi, aucun compte, aucune donnée qui sort du réseau local.'),
    h('button', { class: 'btn small', type: 'button', onclick: () => openDeckEditor() }, '🎨 Éditeur des pages (clé en main)'),
    hubBtn,
    hubRefresh,
    hubOut,
  );
  if (hubEnabled()) void hubStatus().then(paintHub).catch(() => undefined);
  legacy.append(hubWrap);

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

/** Galerie ATERRE : dispositions de HUD partagées par l'organisation, servies par le site. */
async function openGallery(): Promise<void> {
  const list = h('div', { class: 'form-stack' }, h('p', { class: 'muted' }, 'Chargement de la galerie…'));
  openModal('★ Galerie ATERRE — dispositions de HUD', list);
  let items: GalleryItem[] = [];
  try {
    const r = await Api.gallery();
    items = r.data.items;
  } catch (e) {
    list.replaceChildren(h('p', { class: 'error' }, `Galerie indisponible : ${e instanceof Error ? e.message : String(e)}`),
      h('p', { class: 'muted small' }, 'Le plugin « ATERRE – Galerie » doit être installé et actif sur le site.'));
    return;
  }
  clear(list);
  list.append(h('p', { class: 'muted small' }, 'Choisis une disposition : elle remplace ton HUD actuel (tu pourras la retoucher en mode édition, ou réimporter ton HUD exporté pour revenir en arrière).'));
  if (!items.length) {
    list.append(h('p', { class: 'muted' }, 'La galerie est vide pour l’instant — sois le premier à partager ton HUD !'),
      h('p', { class: 'muted small' }, 'Exporte ton HUD (bouton « Exporter mon HUD »), puis dépose-le dans ATERRE Galerie sur le site.'));
    return;
  }
  for (const it of items) {
    list.append(h('section', { class: 'rep-card' },
      h('header', { class: 'rep-head' },
        h('h3', {}, it.title),
        h('span', { class: 'rep-rank' }, [it.author, it.kind === 'theme' ? 'thème' : 'HUD', it.updated ? new Date(it.updated).toLocaleDateString('fr-FR') : null].filter(Boolean).join(' · '))),
      h('p', { class: 'muted small' }, `${it.hud?.widgets?.length ?? 0} widget(s) — thème ${it.hud?.theme ?? '?'}`),
      h('button', { class: 'btn small primary', type: 'button', onclick: () => {
        if (!it.hud?.widgets?.length) return;
        if (!window.confirm(`Installer « ${it.title} » ? (remplace ton HUD actuel)`)) return;
        saveHud2(it.hud as Hud2);
        void emit('hud2-cfg-changed', {}).catch(() => undefined);
        toast('HUD installé — affiche-le pour le voir.');
      } }, 'Installer ce HUD'),
    ));
  }
}
