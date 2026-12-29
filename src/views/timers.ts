import { Api } from '../api';
import { clear, fmtCountdown, h, toast } from '../util';
import { authHeader, getUser } from '../auth';
import { accountModal } from './wikelo';
import {
  TIMER_DEFAULTS, TIMER_TABS, getHangarEpoch, hangarState, loadTimers, notify, saveTimers, setHangarEpoch, vaultInfo,
} from '../timers/engine';
import { invoke } from '@tauri-apps/api/core';
import { loadKeys } from '../prefs';
import { startVault } from '../timers/engine';
import { openSettings } from '../settings';

let tickHandle: number | undefined;
let activeTab = 'vault';

export function stopTimersLoop() {
  window.clearInterval(tickHandle);
}

/** Alertes + rendu : appelé chaque seconde par la fenêtre principale (même hors de l'onglet Timers). */
export function startAlertLoop() {
  window.clearInterval(tickHandle);
  // Un Worker n'est pas ralenti quand la fenêtre est masquée : les alertes restent à la seconde près.
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(function(){postMessage(1)},1000)'], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = () => alertTick();
  } catch {
    tickHandle = window.setInterval(alertTick, 1000);
  }
}

function alertTick() {
  const now = Date.now();
  const hs = hangarState(getHangarEpoch(), now);
  if (hs.calibrated) {
    if (hs.phase === 'charge' && hs.greenLights === 4 && hs.remainingMs <= 300_000) void notify('ATERRE — Hangar exécutif (T-5 min)', 'Le 5e voyant passe au vert dans moins de 5 minutes.', `hg-pre-${hs.cycleIndex}`);
    if (hs.phase === 'open' && hs.greenLights === 5) void notify('ATERRE — Hangar exécutif OUVERT', 'Les 5 voyants sont verts : le hangar est ouvert.', `hg-open-${hs.cycleIndex}`);
  }
  const t = loadTimers();
  let changed = false;
  for (const [id, c] of Object.entries(t.cd)) {
    if (c.end <= now) {
      void notify('ATERRE — Timer terminé', `${c.label} : PRÊT`, `cd-${id}-${c.end}`);
      delete t.cd[id];
      changed = true;
    }
  }
  if (changed) saveTimers(t);
  if (t.vault) {
    const v = vaultInfo(t.vault.anchor, t.vault.period * 1000, now);
    const cyc = Math.floor((now - t.vault.anchor) / (t.vault.period * 1000));
    if (v.state === 'warn') void notify('Porte du Vault', `Ouverture dans ${TIMER_DEFAULTS.vaultWarnSec} s`, `vw-${t.vault.anchor}-${cyc}`);
    if (v.state === 'open') void notify('Porte du Vault OUVERTE', 'Entre maintenant !', `vo-${t.vault.anchor}-${cyc}`);
  }
}

export async function renderTimers(container: HTMLElement) {
  clear(container);
  const page = h('div', { class: 'view' });
  const status = h('p', { class: 'muted small' });
  container.append(page);

  /* ---------- Hangar ---------- */
  const lights = h('div', { class: 'voyants' }, ...[0, 1, 2, 3, 4].map(() => h('span', { class: 'voyant' })));
  const hgCount = h('div', { class: 'big' }, '--:--');
  const hgNext = h('div', { class: 'muted' }, '');
  const hgOpen = h('div', { class: 'hg-row' }, '');
  const hgClose = h('div', { class: 'hg-row' }, '');
  const hgCycle = h('div', { class: 'muted small' }, '');
  const hgBox = h('section', { class: 'panel' },
    h('h2', {}, 'Hangar exécutif'), h('div', { class: 'muted small' }, 'PYAM-EXHANG-0-1 · cycle de 185 min + 0,699 s'),
    lights, hgCount, hgNext, hgOpen, hgClose, hgCycle,
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn small', type: 'button', onclick: async () => {
        try {
          const cfg = await Api.appConfig();
          if (cfg.hangar.epoch) { setHangarEpoch(cfg.hangar.epoch); status.textContent = `Calage du site récupéré${cfg.hangar.patch ? ` (patch ${cfg.hangar.patch})` : ''}.`; }
          else status.textContent = 'Le site n’a pas encore de calage enregistré.';
        } catch { status.textContent = 'Calage du site indisponible (plugin App Bridge requis).'; }
      } }, 'Récupérer le calage du site'),
      h('button', { class: 'btn small', type: 'button', onclick: () => {
        if (window.confirm('Caler le cycle maintenant ? (tous les voyants viennent de passer au rouge, début de la charge)')) { setHangarEpoch(Date.now()); status.textContent = 'Cycle calé sur maintenant.'; }
      } }, 'Le cycle redémarre maintenant')),
  );

  /* ---------- Vault ---------- */
  const vaultTime = h('div', { class: 'big' }, '—');
  const vaultState = h('div', { class: 'muted' }, 'Timer non lancé');
  const shareBtn = h('button', { class: 'btn', type: 'button', title: 'Publier la prochaine ouverture sur le site : tous les membres la verront' }, '⇧ Partager avec l’org');
  const vaultBox = h('section', { class: 'panel' },
    h('h2', {}, 'Porte du Vault'), h('div', { class: 'muted small' }, `Ruin Station · Ghost Arena. Ouverte ${TIMER_DEFAULTS.vaultOpenSec} s toutes les ${TIMER_DEFAULTS.vaultPeriodMin} min ; lumières bleues ${TIMER_DEFAULTS.vaultWarnSec} s avant. Clique dès que tu la vois s’ouvrir.`),
    vaultTime, vaultState,
    h('div', { class: 'toolbar' },
      h('button', { class: 'btn primary', type: 'button', onclick: () => startVault() }, 'La porte vient de s’ouvrir'),
      shareBtn,
      h('button', { class: 'btn', type: 'button', onclick: () => { const t = loadTimers(); t.vault = null; saveTimers(t); } }, 'Arrêter')),
  );
  shareBtn.addEventListener('click', () => {
    const t = loadTimers();
    if (!t.vault) { toast('Lance d’abord le timer du Vault (clique quand la porte s’ouvre).'); return; }
    const share = async () => {
      const auth = await authHeader();
      if (!auth) { toast('Aucun compte connecté.'); return; }
      const now = Date.now();
      const v = vaultInfo(t.vault!.anchor, t.vault!.period * 1000, now);
      const open = v.state === 'open';
      try {
        await Api.publishSharedTimer(
          { type: 'vault', label: open ? 'Vault OUVERT — fermeture' : 'Vault — prochaine ouverture', ends_at: Math.round((now + v.ms) / 1000) },
          auth,
        );
        toast('Partagé avec l’org : tout le monde voit le compte à rebours.');
        void refreshOrg();
      } catch (e) { toast(`Échec du partage : ${e instanceof Error ? e.message : String(e)}`); }
    };
    if (!getUser()) accountModal(() => void share());
    else void share();
  });

  /* ---------- Compteurs (imprimantes, compboards, grotte) ---------- */
  const tabs = h('nav', { class: 'subtabs' });
  const groupsBox = h('div', {});
  const active = h('div', { class: 'cd-list' });

  const drawGroups = () => {
    clear(tabs); clear(groupsBox);
    for (const t of TIMER_TABS) tabs.append(h('button', { class: `subtab${activeTab === t.id ? ' active' : ''}`, type: 'button', onclick: () => { activeTab = t.id; drawGroups(); } }, t.label));
    const cur = TIMER_TABS.find((t) => t.id === activeTab) ?? TIMER_TABS[0];
    if (cur.note) groupsBox.append(h('p', { class: 'muted small' }, cur.note));
    for (const g of cur.groups) {
      const row = h('div', { class: 'timer-group' }, h('h4', {}, g.title));
      for (const it of g.items) {
        row.append(h('button', { class: 'btn small', type: 'button', onclick: () => {
          const t = loadTimers(); t.cd[it.id] = { label: it.label, end: Date.now() + it.min * 60_000 }; saveTimers(t);
        } }, `${it.label} · ${it.min} min`));
      }
      groupsBox.append(row);
    }
  };
  drawGroups();

  /* ---------- Timers de l'org (partagés via le site) ---------- */
  const orgList = h('div', { class: 'cd-list' });
  const orgBox = h('section', { class: 'panel wide' },
    h('h2', {}, 'Timers de l’org'),
    h('div', { class: 'muted small' }, 'Partagés par les membres via le site (plugin ATERRE – Timers). Rafraîchis automatiquement toutes les 60 s.'),
    orgList,
    h('div', { class: 'toolbar' }, h('button', { class: 'btn small', type: 'button', onclick: () => void refreshOrg() }, '⇩ Rafraîchir maintenant')),
  );
  let orgTimers: import('../api').SharedTimer[] = [];
  let orgOffset = 0; // décalage horloge locale ↔ serveur (ms)
  const refreshOrg = async () => {
    try {
      const d = await Api.sharedTimers();
      orgTimers = d.timers ?? [];
      orgOffset = Date.now() - d.server_time * 1000;
      paintOrg();
    } catch { /* site injoignable : on garde l'affichage actuel */ }
  };
  const paintOrg = () => {
    clear(orgList);
    if (!orgTimers.length) { orgList.append(h('p', { class: 'muted small' }, 'Aucun timer partagé pour le moment. Lance le Vault et clique « ⇧ Partager avec l’org ».')); return; }
    const now = Date.now() - orgOffset;
    for (const t of orgTimers) {
      const left = t.ends_at * 1000 - now;
      const icon = t.type === 'vault' ? '🗝' : '📅';
      orgList.append(h('div', { class: 'row-line', 'data-timer-id': t.id },
        h('span', {}, `${icon} ${t.label} — `), h('b', {}, left > 0 ? fmtCountdown(left) : 'terminé'),
        h('span', { class: 'muted small' }, `par ${t.author}`),
        h('button', {
          class: 'btn small', type: 'button', title: 'Retirer ce timer du site',
          onclick: async () => {
            const auth = await authHeader();
            if (!auth) { toast('Connecte-toi avec ton compte ATERRE pour retirer un timer.'); return; }
            try { await Api.removeSharedTimer(t.id, auth); void refreshOrg(); } catch (e) { toast(`Retrait refusé : ${e instanceof Error ? e.message : String(e)}`); }
          },
        }, '✕')));
    }
  };
  void refreshOrg();
  const orgLoop = window.setInterval(() => { if (!document.body.contains(page)) { window.clearInterval(orgLoop); return; } void refreshOrg(); }, 60_000);

  const countersBox = h('section', { class: 'panel wide' }, h('h2', {}, 'Timers à lancer'), tabs, groupsBox, h('h4', {}, 'Timers actifs'), active);
  page.append(
    h('header', { class: 'view-head' }, h('div', {}, h('div', { class: 'eyebrow' }, 'Pyro · zones contestées'), h('h1', {}, 'Timers & HUD'),
      h('p', { class: 'muted' }, `HUD par-dessus Star Citizen (mode « Fenêtré sans bordure ») : ${loadKeys().toggle} pour l’afficher/masquer, ${loadKeys().mv} pour le déplacer. Raccourcis et position modifiables dans les réglages.`)),
      h('div', { class: 'head-actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: async () => { try { const v = await invoke<boolean>('toggle_overlay'); status.textContent = v ? 'HUD affiché.' : 'HUD masqué.'; } catch (e) { status.textContent = String(e); } } }, 'Afficher / masquer le HUD'),
        h('button', { class: 'btn', type: 'button', onclick: () => openSettings('hud') }, 'Réglages du HUD'))),
    status, h('div', { class: 'grid-2' }, hgBox, vaultBox), orgBox, countersBox,
  );

  const paint = () => {
    const now = Date.now();
    const hs = hangarState(getHangarEpoch(), now);
    lights.querySelectorAll('.voyant').forEach((d, i) => d.classList.toggle('is-green', i < hs.greenLights));
    hgCount.textContent = hs.calibrated ? fmtCountdown(hs.remainingMs) : 'NON CALÉ';
    hgNext.textContent = hs.calibrated ? `Prochain : ${hs.nextLabel}` : 'Récupère le calage du site ou cale le cycle à la main.';
    hgOpen.textContent = hs.calibrated ? (hs.phase === 'open' ? '🔓 Hangar ouvert' : `🔓 Ouverture dans ${fmtCountdown(hs.opensInMs)}`) : '';
    hgClose.textContent = hs.calibrated ? (hs.phase === 'reset' ? `🔒 Fermé — rouvre dans ${fmtCountdown(hs.opensInMs)}` : `🔒 Fermeture dans ${fmtCountdown(hs.closesInMs)}`) : '';
    hgCycle.textContent = hs.calibrated ? `Fin du cycle complet (reset) dans ${fmtCountdown(hs.cycleLeftMs)}` : '';
    const t = loadTimers();
    if (t.vault) {
      const v = vaultInfo(t.vault.anchor, t.vault.period * 1000, now);
      vaultTime.textContent = fmtCountdown(v.ms);
      vaultState.textContent = v.state === 'open' ? 'OUVERTE : entre maintenant !' : v.state === 'warn' ? 'Lumières bleues : ouverture imminente' : 'Fermée : prochaine ouverture dans';
      vaultBox.className = `panel vault-${v.state}`;
      shareBtn.disabled = false;
    } else { vaultTime.textContent = '—'; vaultState.textContent = 'Timer non lancé'; vaultBox.className = 'panel'; shareBtn.disabled = true; }
    // Comptes à rebours de l'org : mis à jour chaque seconde entre les rafraîchissements.
    for (const row of orgList.querySelectorAll('.row-line')) {
      const id = (row as HTMLElement).dataset.timerId;
      const t2 = orgTimers.find((x) => x.id === id);
      if (!t2) continue;
      const left = t2.ends_at * 1000 - (now - orgOffset);
      const b = row.querySelector('b');
      if (b) b.textContent = left > 0 ? fmtCountdown(left) : 'terminé';
    }
    clear(active);
    const ids = Object.keys(t.cd);
    if (!ids.length) active.append(h('p', { class: 'muted small' }, 'Aucun timer actif.'));
    for (const id of ids) {
      const c = t.cd[id];
      active.append(h('div', { class: 'row-line' }, h('span', {}, c.label), h('b', {}, fmtCountdown(c.end - now)),
        h('button', { class: 'btn small', type: 'button', onclick: () => { const s = loadTimers(); delete s.cd[id]; saveTimers(s); } }, 'Stop')));
    }
  };
  paint();
  const loop = window.setInterval(() => { if (!document.body.contains(page)) { window.clearInterval(loop); return; } paint(); }, 1000);
}
