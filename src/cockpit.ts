/* Cockpit cliquable — Phase B : résout une action SC → touche (Phase A) et l'envoie au jeu (Phase B).
   Utilisé par le widget cockpit du HUD 2.0 ; l'overlay n'étant pas focusable, la fenêtre
   au premier plan reste Star Citizen et reçoit la touche via SendInput. */

import { invoke } from '@tauri-apps/api/core';
import { bindsRead, mergeBinds, type MergedBind } from './binds';
import { lsGet } from './util';

/** action SC → bind effectif (perso prioritaire sur défaut). */
let catalog: Map<string, MergedBind> | null = null;

/** Charge (une fois) le catalogue de binds : dossier mémorisé des Réglages ou défauts intégrés. */
export async function cockpitInit(): Promise<boolean> {
  if (catalog) return true;
  const dir = lsGet<string>('aterre_binds_dir', '');
  if (!dir) return false;
  try {
    const set = await bindsRead(dir);
    catalog = new Map(mergeBinds(set.files, null).map((b) => [b.action, b]));
    return true;
  } catch {
    return false;
  }
}

/** Libellé joli de la touche d'une action ('' si inconnu — le HUD repeint toutes les 1 s). */
export function cockpitKeyHint(action: string): string {
  return catalog?.get(action)?.label ?? '';
}

/** True si l'action existe dans les binds connus. */
export function cockpitKnown(action: string): boolean {
  return catalog?.has(action) ?? false;
}

/** Envoie la touche de l'action au jeu. Renvoie le libellé envoyé (pour le retour visuel). */
export async function cockpitPress(action: string): Promise<string> {
  await cockpitInit();
  const b = catalog?.get(action);
  if (!b) throw new Error(`action « ${action} » absente des binds (re-régler dans Réglages)`);
  const mods = b.mods.filter((m) => m && m.toLowerCase() !== 'kb1');
  await invoke('keys_send', { mods, key: b.key });
  return b.label;
}
