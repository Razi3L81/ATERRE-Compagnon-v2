/* Cockpit cliquable — Phase A : lecture des binds Star Citizen (action → touche). */

import { invoke } from '@tauri-apps/api/core';
import { DEFAULT_BINDS } from './binds-default';

export interface BindAction {
  action: string;
  input: string;
  mods: string[];
  key: string;
  mode: string;
}
export interface BindMap {
  name: string;
  actions: BindAction[];
}
export interface BindFile {
  file: string;
  profile: string;
  modified: number;
  maps: BindMap[];
  total: number;
}

export interface BindSet {
  dir: string;
  files: BindFile[];
}

let cache: BindSet | null = null;

/** Dossiers `controls/mappings` détectés automatiquement (le plus récent en premier). */
export async function bindsFindDirs(): Promise<string[]> {
  return invoke<string[]>('binds_find_dirs');
}

export const DEFAULT_BINDS_FILE = '(intégré) défauts clavier Star Citizen';

/** Lit tous les fichiers de binds d'un dossier (parse Rust, double format SC 4.x + hérité).
 *  Si aucun profil complet n'existe localement (les exports du jeu ne contiennent que les
 *  touches modifiées), on ajoute le catalogue de défauts intégré au Compagnon. */
export async function bindsRead(dir: string, force = false): Promise<BindSet> {
  if (!force && cache && cache.dir === dir) return cache;
  let files = await invoke<BindFile[]>('binds_read', { path: dir });
  const best = files.reduce((a, f) => Math.max(a, f.total), 0);
  if (best < DEFAULT_BINDS.reduce((a, m) => a + m.actions.length, 0)) {
    files = [...files, {
      file: DEFAULT_BINDS_FILE,
      profile: 'défauts du jeu (intégrés)',
      modified: 0,
      maps: DEFAULT_BINDS,
      total: DEFAULT_BINDS.reduce((a, m) => a + m.actions.length, 0),
    }];
  }
  cache = { dir, files };
  return cache;
}

const PRETTY: Record<string, string> = {
  minus: '-', equals: '=', comma: ',', period: '.', slash: '/', backslash: '\\',
  semicolon: ';', apostrophe: "'", bracketleft: '[', bracketright: ']',
  space: 'ESPACE', enter: 'ENTRÉE', tab: 'TAB', backspace: 'RET. ARR',
  escape: 'ÉCHAP', capslock: 'MAJ. FIXE', lshift: 'MAJ', rshift: 'MAJ',
  lctrl: 'CTRL', rctrl: 'CTRL', lalt: 'ALT', ralt: 'ALT',
  left: '←', right: '→', up: '↑', down: '↓',
};

/** Joli libellé d'un bind côté TS (miroir du Rust utilisé dans les widgets). */
export function bindLabel(a: BindAction): string {
  const key = PRETTY[a.key.toLowerCase()] ?? upperKey(a.key);
  return [...a.mods.map((m) => PRETTY[m.toLowerCase()] ?? upperKey(m)), key].join(' + ');
}

function upperKey(k: string): string {
  if (k.toLowerCase().startsWith('mouse')) return `Souris ${k.slice(5)}`;
  if (/^(jv_|joystick)/i.test(k)) return `Joyst. ${k}`;
  return k.length <= 1 ? k.toUpperCase() : k.toUpperCase();
}

/** Recherche d'une action par sous-chaîne dans un fichier de binds. */
export function searchBinds(files: BindFile[], file: string | null, query: string): BindAction[] {
  const q = query.trim().toLowerCase();
  const pool: BindAction[] = [];
  for (const f of files) {
    if (file && f.file !== file) continue;
    for (const m of f.maps) for (const a of m.actions) pool.push(a);
  }
  if (!q) return pool.slice(0, 80);
  return pool.filter((a) => a.action.toLowerCase().includes(q) || bindLabel(a).toLowerCase().includes(q)).slice(0, 80);
}

export interface MergedBind {
  map: string;
  action: string;
  label: string;
  mode: string;
  /** « perso » = défini dans un profil du joueur, « défaut » = touche par défaut du jeu. */
  source: 'perso' | 'defaut';
  file: string;
  /** Touche brute + modificateurs (pour l'envoi au jeu). */
  key: string;
  mods: string[];
}

/**
 * Fusionne le profil complet (le plus gros fichier = touches par défaut) avec les
 * petits profils d'export du jeu (qui ne contiennent QUE les touches modifiées).
 * Une touche perso écrase toujours la touche par défaut de la même action.
 */
export function mergeBinds(files: BindFile[], selected: string | null): MergedBind[] {
  if (!files.length) return [];
  const base = files.reduce((a, b) => (b.total > a.total ? b : a));
  const result = new Map<string, MergedBind>();
  for (const map of base.maps) {
    for (const a of map.actions) {
      result.set(`${map.name}/${a.action}/${a.mode}`, {
        map: map.name, action: a.action, label: bindLabel(a), mode: a.mode, source: 'defaut', file: base.file,
        key: a.key, mods: a.mods,
      });
    }
  }
  for (const f of files) {
    if (f.file === base.file) continue;
    if (selected && f.file !== selected) continue;
    for (const map of f.maps) {
      for (const a of map.actions) {
        result.set(`${map.name}/${a.action}/${a.mode}`, {
          map: map.name, action: a.action, label: bindLabel(a), mode: a.mode, source: 'perso', file: f.file,
          key: a.key, mods: a.mods,
        });
      }
    }
  }
  return [...result.values()].sort((x, y) => x.map.localeCompare(y.map) || x.action.localeCompare(y.action));
}
