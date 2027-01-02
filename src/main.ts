import './styles.css';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { invoke } from '@tauri-apps/api/core';
import { Api } from './api';
import { DEFAULT_REFERRAL_CODE, referralUrl } from './config';
import { getCloseBehavior, loadKeys, loadMobiKeys, setCloseBehavior, shortcutDefs } from './prefs';
import { autoCheckUpdate } from './updater';
import { openSettings } from './settings';
import { checkSite, purgeCache } from './site';
import { renderAgence } from './views/agence';
import { renderLoaners } from './views/loaners';
import { renderLoot } from './views/loot';
import { renderShips } from './views/ships';
import { renderTimers, startAlertLoop } from './views/timers';
import { renderVerseTime } from './views/versetime';
import { renderWikelo } from './views/wikelo';
import { renderTrade } from './views/trade';
import { renderTelemetry } from './views/telemetry';
import { renderGameTools } from './views/gametools';
import { renderScMiner } from './views/scminer';
import { renderReputation } from './views/reputation';
import { renderLogbook } from './views/logbook';
import { renderCraft } from './views/craft';
import { autoConnect, startTelemetryPolling } from './telemetry';
import { startAlerts, ensureVoicePackFromSite } from './alerts';
import { hubEnabled, hubPushActions, hubSyncLayout, startAppDataSync } from './hub';

import { renderFrame } from './views/frame';
import { cachedModules, loadVisibleModules } from './modules';
import { AppModule } from './api';
import { startOverlay2 } from './hud2/overlay2';
import { startRegionWindow, isRegionLabel } from './hud2/region';
import { setHangarEpoch } from './timers/engine';
import { h, lsGet, lsSet, nav, openExternal, openModal, toast, ViewId } from './util';

const root = document.getElementById('app') as HTMLElement;
function overlayLabel(): string {
  try { return getCurrentWindow().label; } catch { /* hors Tauri (page de démonstration) */ }
  if (/demo\.html$/.test(location.pathname) || new URLSearchParams(location.search).has('win')) return 'overlay';
  return '';
}

const label = overlayLabel();
const startedAt = performance.now();

let modules: AppModule[] = [];
const FLUSH = new Set(['versetime', 'scminer']);

let current: ViewId = lsGet<ViewId>('aterre_last_view', 'loot');

function referralBar(): HTMLElement {
  let code = lsGet<string>('aterre_ref_code', DEFAULT_REFERRAL_CODE);
  const codeEl = h('code', { class: 'ref-code', title: 'Cliquer pour copier' }, code);
  const btn = h('button', { class: 'btn primary small', type: 'button', onclick: () => void openExternal(referralUrl(code)) }, 'S’inscrire');
  codeEl.addEventListener('click', () => { void navigator.clipboard?.writeText(code); codeEl.textContent = 'Copié !'; window.setTimeout(() => { codeEl.textContent = code; }, 1200); });
  void Api.appConfig().then((cfg) => {
    if (cfg.referral?.[0] && /^STAR-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cfg.referral[0])) {
      code = cfg.referral[0];
      lsSet('aterre_ref_code', code);
      codeEl.textContent = code;
    }
    if (cfg.hangar?.epoch) setHangarEpoch(cfg.hangar.epoch);
  }).catch(() => undefined);
  return h('div', { class: 'refbar' }, h('span', {}, 'Rejoins Star Citizen avec un code de parrainage :'), codeEl, btn);
}

async function show(view: ViewId, shell: { content: HTMLElement; nav: HTMLElement }) {
  const m = modules.find((x) => x.id === view);
  if (!m) return;
  if (m.type === 'link') { if (m.url) void openExternal(m.url); return; }
  current = view;
  lsSet('aterre_last_view', view);
  shell.nav.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  const c = shell.content;
  c.className = `content${m.type === 'frame' || FLUSH.has(view) ? ' flush' : ''}`;
  if (m.type === 'frame') { renderFrame(c, m); return; }
  switch (view) {
    case 'loot': await renderLoot(c); break;
    case 'wikelo': await renderWikelo(c); break;
    case 'loaners': await renderLoaners(c); break;
    case 'versetime': renderVerseTime(c); break;
    case 'timers': await renderTimers(c); break;
    case 'ships': await renderShips(c); break;
    case 'trade': await renderTrade(c); break;
    case 'telemetry': await renderTelemetry(c); break;
    case 'gametools': await renderGameTools(c); break;
    case 'scminer': await renderScMiner(c); break;
    case 'agence': renderAgence(c); break;
    case 'reputation': renderReputation(c); break;
    case 'logbook': await renderLogbook(c); break;
    case 'craft': renderCraft(c); break;
    default: c.replaceChildren(h('p', { class: 'muted' }, 'Ce module n’est pas encore disponible dans cette version de l’application. Mets l’app à jour.'));
  }
}

function buildNav(shell: { content: HTMLElement; nav: HTMLElement }) {
  shell.nav.replaceChildren();
  for (const m of modules) {
    // Séparateurs et titres de section : définis dans Réglages → ATERRE Compagnon (site),
    // affichés tels quels dans la barre latérale, non masquables ni cliquables.
    if (m.type === 'separator') { shell.nav.append(h('div', { class: 'navsep' })); continue; }
    if (m.type === 'heading') { shell.nav.append(h('div', { class: 'navhead' }, m.label || '')); continue; }
    shell.nav.append(h('button', { class: `navbtn${m.id === current ? ' active' : ''}`, type: 'button', 'data-view': m.id, onclick: () => void show(m.id, shell) }, (m.label || m.id) + (m.type === 'link' ? ' ↗' : '')));
  }
}

/* ---------- Fermeture : zone de notification ou quitter ---------- */
function askClose() {
  const remember = h('input', { type: 'checkbox' });
  const choose = (mode: 'tray' | 'quit') => {
    if (remember.checked) setCloseBehavior(mode);
    modal.close();
    void invoke(mode === 'tray' ? 'hide_main' : 'quit_app');
  };
  const body = h('div', { class: 'form-stack' },
    h('p', {}, 'Que veux-tu faire ?'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => choose('tray') }, 'Réduire dans la zone de notification (reste actif en arrière-plan)'),
    h('button', { class: 'btn danger', type: 'button', onclick: () => choose('quit') }, 'Quitter complètement'),
    h('label', { class: 'check' }, remember, ' Se souvenir de mon choix (modifiable dans les Réglages)'),
  );
  const modal = openModal('Fermer ATERRE Compagnon', body);
}

function installCloseHandler() {
  // getCurrentWindow() lève si l'API Tauri n'est pas encore injectée (démarrage de WebView2,
  // fenêtre ouverte avant l'IPC) : dans ce cas on réessaie, mais on ne bloque jamais l'affichage.
  const tryInstall = (attempt = 0) => {
    try {
      void getCurrentWindow().onCloseRequested((event) => {
        event.preventDefault();
        const b = getCloseBehavior();
        if (b === 'quit') void invoke('quit_app');
        else if (b === 'tray') void invoke('hide_main');
        else askClose();
      });
    } catch {
      if (attempt < 40) setTimeout(() => tryInstall(attempt + 1), 250);
    }
  };
  tryInstall();
}

async function startMain() {
  const navEl = h('nav', { class: 'sidenav' });
  const content = h('main', { class: 'content' });
  const shell = { content, nav: navEl };
  // Affichage immédiat avec le dernier menu connu (cache local) — la réponse du site
  // n'est plus bloquante : un site lent ou injoignable ne doit pas laisser la fenêtre blanche.
  modules = cachedModules();
  if (!modules.some((m) => m.id === current && m.type !== 'link')) current = modules.find((m) => m.type !== 'link')?.id ?? 'loot';
  buildNav(shell);
  const hud = h('button', { class: 'btn small', type: 'button', title: 'Afficher / masquer le HUD', onclick: () => void invoke('toggle_overlay').catch(() => undefined) }, 'HUD');
  const cog = h('button', { class: 'btn small', type: 'button', title: 'Réglages', 'aria-label': 'Réglages', onclick: () => openSettings('general') }, '⚙ Réglages');
  // Barre latérale permanente (option 5) : logo en tête, modules en colonne, HUD/Réglages en bas.
  // Aucune limite de largeur de fenêtre : la liste défile si elle grandit au-delà de la hauteur.
  const sidebar = h('aside', { class: 'sidebar' },
    h('img', { class: 'logo', src: '/assets/logo.png', alt: 'ATERRE — Agence Tout Risque' }),
    navEl,
    h('div', { class: 'sidefoot' }, hud, cog),
  );
  root.append(
    referralBar(),
    h('div', { class: 'shell' }, sidebar, content),
  );
  nav.addEventListener('go', (e) => void show((e as CustomEvent<ViewId>).detail, shell));
  const applyModules = (list: AppModule[]) => {
    modules = list;
    if (!modules.some((m) => m.id === current && m.type !== 'link')) { current = modules.find((m) => m.type !== 'link')?.id ?? 'loot'; void show(current, shell); }
    buildNav(shell);
  };
  nav.addEventListener('modules', () => {
    void loadVisibleModules().then(applyModules);
  });
  // Rafraîchit le menu depuis le site en arrière-plan (4 s max), sans retarder l'affichage.
  void loadVisibleModules().then((list) => {
    applyModules(list);
    console.info(`[boot] menu du site appliqué (${list.length} modules) à ${Math.round(performance.now() - startedAt)} ms`);
  });

  // Mise en page du menu modifiée sur le site (Réglages → ATERRE Compagnon) :
  // rechargée dès le retour de focus sur la fenêtre, sans attendre l'expiration du cache.
  let lastMenuRefresh = 0;
  window.addEventListener('focus', () => {
    const now = Date.now();
    if (now - lastMenuRefresh < 5000) return;
    lastMenuRefresh = now;
    purgeCache('modules');
    nav.dispatchEvent(new Event('modules'));
  });

  // L'affichage d'abord : aucun appel système ne doit pouvoir empêcher l'UI de se montrer.
  installCloseHandler();
  await show(current, shell);
  startAlertLoop();
  startTelemetryPolling(1000);
  startAlerts();
  ensureVoicePackFromSite();
  // Hub mobile : catalogue cockpit + layout disponibles dès l'activation.
  if (hubEnabled()) {
    void hubPushActions().catch(() => undefined);
  }
  hubSyncLayout();
  startAppDataSync();
  void autoConnect();

  // Raccourcis choisis par l'utilisateur
  void invoke('set_shortcuts', { shortcuts: shortcutDefs(loadKeys()) }).catch((e) => toast(String(e), 8000));
  void invoke('set_mobi_keys', { cfg: loadMobiKeys() }).catch((e) => toast(`Touches mobiglas : ${e}`, 8000));

  // Les pages embarquées (SC Miner, Verse Time) demandent à ouvrir leurs liens dans le navigateur
  window.addEventListener('message', (e) => {
    if (e.origin !== window.location.origin) return;
    const d = e.data as { type?: string; url?: string } | null;
    if (d?.type === 'open-external' && d.url) void openExternal(d.url);
  });

  // Splashscreen : on le garde au moins ~1,8 s pour qu'il reste lisible
  const wait = Math.max(0, 1800 - (performance.now() - startedAt));
  window.setTimeout(() => void invoke('app_ready').catch(() => undefined), wait);

  // Mise à jour de l'application (silencieuse, quelques secondes après le démarrage)
  window.setTimeout(() => void autoCheckUpdate(), 20_000);

  // Synchronisation avec le site (plugins ATERRE actifs / mis à jour)
  void checkSite().then((r) => {
    if (r?.changed) {
      toast('Le site ATERRE a été mis à jour : les données ont été rafraîchies.', 7000);
      nav.dispatchEvent(new Event('modules'));
      void show(current, shell);
    }
  });
}

if (isRegionLabel(label)) startRegionWindow(root);
else if (label === 'overlay') startOverlay2(root);
else void startMain();
