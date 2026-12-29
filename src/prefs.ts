import { lsGet, lsSet } from './util';

/* Réglages partagés entre la fenêtre principale et le HUD (même localStorage). */

export type CloseBehavior = 'ask' | 'tray' | 'quit';
export const getCloseBehavior = (): CloseBehavior => lsGet<CloseBehavior>('aterre_close', 'ask');
export const setCloseBehavior = (v: CloseBehavior) => lsSet('aterre_close', v);

export interface ShortcutSettings { toggle: string; edit: string; lock: string; mv: string; vault: string; route: string }
export const KEYS_DEFAULT: ShortcutSettings = { toggle: 'Alt+Shift+A', edit: 'Alt+Shift+E', lock: 'Alt+Shift+L', mv: 'Alt+Shift+M', vault: 'Alt+Shift+V', route: 'Alt+Shift+N' };
export const loadKeys = (): ShortcutSettings => ({ ...KEYS_DEFAULT, ...lsGet<Partial<ShortcutSettings>>('aterre_keys_v1', {}) });
export const saveKeys = (k: ShortcutSettings) => lsSet('aterre_keys_v1', k);
export const shortcutDefs = (k: ShortcutSettings) => [
  { action: 'toggle', combo: k.toggle }, { action: 'edit', combo: k.edit }, { action: 'lock', combo: k.lock }, { action: 'move', combo: k.mv },
  { action: 'vault', combo: k.vault }, { action: 'route', combo: k.route },
];

/* Touches du mobiglas (masquage automatique du HUD) : touches clavier + boutons manette/joystick.
   Les noms de touches clavier suivent les mêmes conventions que les raccourcis (F1, Escape, A, Espace…) ;
   les boutons manette/joystick utilisent les noms gilrs (South, East, LeftTrigger…). */
export interface MobiKeysSettings { kb: string[]; pad: string[] }
export const MOBI_DEFAULT: MobiKeysSettings = { kb: ['F1', 'F2', 'F11', 'Escape'], pad: [] };
export const loadMobiKeys = (): MobiKeysSettings => ({
  kb: lsGet<string[]>('aterre_mobi_kb', MOBI_DEFAULT.kb),
  pad: lsGet<string[]>('aterre_mobi_pad', MOBI_DEFAULT.pad),
});
export const saveMobiKeys = (v: MobiKeysSettings) => { lsSet('aterre_mobi_kb', v.kb); lsSet('aterre_mobi_pad', v.pad); };
