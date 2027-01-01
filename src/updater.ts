import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { relaunch } from '@tauri-apps/plugin-process';
import { check, Update } from '@tauri-apps/plugin-updater';
import { h, lsGet, openModal, toast } from './util';

export const AUTO_UPDATE_KEY = 'aterre_auto_update';
export const autoUpdateEnabled = () => lsGet<boolean>(AUTO_UPDATE_KEY, true);
export const appVersion = () => getVersion().catch(() => '?');

/** App distribuée via le Microsoft Store (package MSIX) : les mises à jour sont gérées par le Store. */
let storeCache: boolean | null = null;
export async function isStorePackage(): Promise<boolean> {
  if (storeCache === null) storeCache = await invoke<boolean>('is_store_package').catch(() => false);
  return storeCache;
}

/** Cherche une version plus récente (signature vérifiée avec la clé publique intégrée à l’application). */
export async function findUpdate(): Promise<Update | null> {
  return await check();
}

/** Traduit les erreurs du plugin updater en phrases utiles (sinon : « Could not fetch a valid release JSON… »). */
export function describeUpdateError(e: unknown): string {
  const raw = String(e);
  if (/release json|fetch|network|timed out|connect|dns/i.test(raw)) {
    return 'Serveur de mises à jour injoignable (ou aucune version publiée pour l’instant). Vérifie ta connexion ; en build local tu es déjà sur la version de développement.';
  }
  if (/signature|verify|key/i.test(raw)) {
    return 'Mise à jour rejetée : signature du serveur invalide ou clé obsolète.';
  }
  if (/404|not found/i.test(raw)) {
    return 'Aucune version publiée sur le serveur de mises à jour.';
  }
  return `Vérification impossible : ${raw}`;
}

/** Fenêtre « Mise à jour disponible » : télécharge, installe puis relance. */
export function showUpdateDialog(u: Update) {
  const progress = h('div', { class: 'small muted' }, '');
  const go = h('button', { class: 'btn primary', type: 'button' }, 'Installer et redémarrer');
  const later = h('button', { class: 'btn', type: 'button', onclick: () => modal.close() }, 'Plus tard');
  go.addEventListener('click', async () => {
    go.disabled = true; later.disabled = true;
    let total = 0; let got = 0;
    try {
      await u.downloadAndInstall((ev) => {
        if (ev.event === 'Started') total = ev.data.contentLength ?? 0;
        else if (ev.event === 'Progress') { got += ev.data.chunkLength; progress.textContent = total ? `Téléchargement… ${Math.round((got / total) * 100)} %` : 'Téléchargement…'; }
        else if (ev.event === 'Finished') progress.textContent = 'Installation…';
      });
      await relaunch();
    } catch (e) {
      go.disabled = false; later.disabled = false;
      progress.textContent = `Échec de la mise à jour : ${String(e)}`;
    }
  });
  const modal = openModal(`Mise à jour disponible — ${u.version}`, h('div', { class: 'form-stack' },
    h('p', {}, `Version installée : ${u.currentVersion} → nouvelle version : ${u.version}.`),
    u.body ? h('p', { class: 'small muted', style: 'white-space:pre-wrap' }, u.body) : null,
    progress, h('div', { class: 'toolbar' }, go, later)));
}

/** Vérification silencieuse au démarrage. */
export async function autoCheckUpdate() {
  // Version Store : le Microsoft Store gère les mises à jour, on ne vérifie rien soi-même.
  if (!autoUpdateEnabled() || (await isStorePackage())) return;
  try {
    const u = await findUpdate();
    if (u) { toast(`Mise à jour ${u.version} disponible.`, 6000); showUpdateDialog(u); }
  } catch { /* hors-ligne ou serveur de mises à jour non configuré : on ignore */ }
}
