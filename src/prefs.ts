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
