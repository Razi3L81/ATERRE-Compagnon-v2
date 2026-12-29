import type { TelSnapshot } from '../telemetry';
import { lsGet, lsSet } from '../util';

/* Modèle du HUD 2.0 : une liste de widgets positionnés en pourcentage de l'écran,
   visibles selon la situation du joueur (à pied, EVA, en vaisseau). */

export type Profile = 'foot' | 'eva' | 'seat';
export const PROFILES: { id: Profile; label: string }[] = [
  { id: 'foot', label: 'À pied' },
  { id: 'eva', label: 'EVA' },
  { id: 'seat', label: 'Vaisseau / véhicule' },
];
const ALL: Profile[] = ['foot', 'eva', 'seat'];

export type Category = 'personnage' | 'vaisseau' | 'systemes' | 'armes' | 'aterre';
export const CATEGORY_LABELS: Record<Category, string> = {
  personnage: 'Personnage',
  vaisseau: 'Vaisseau',
  systemes: 'Systèmes',
  armes: 'Armes',
  aterre: 'ATERRE',
};

export interface WidgetInst {
  id: string;
  type: string;
  /** % de la largeur de l'écran (coin haut-gauche du widget). */
  x: number;
  /** % de la hauteur de l'écran. */
  y: number;
  /** Échelle du widget (1 = taille normale). */
  scale: number;
  /** Variante de rendu (ex. cercle / barre pour une jauge). */
  variant: string;
  /** Profils où le widget est visible. */
  profiles: Profile[];
  opts: Record<string, string>;
  /** Position ajustée pour un mode précis (sinon la position de base x/y s'applique). */
  pos?: Partial<Record<Profile, { x: number; y: number }>>;
}

export type HudTheme = 'acier' | 'neon' | 'amber' | 'verde' | 'violet' | 'neige';
export interface Hud2 {
  v: 2;
  /** Index de l'écran (-1 = écran principal). */
  monitor: number;
  /** 0.3 .. 1 */
  opacity: number;
  /** N'afficher que quand Star Citizen tourne. */
  onlyWhenGame: boolean;
  theme: HudTheme;
  clickThrough: boolean;
  widgets: WidgetInst[];
}

export const HUD2_KEY = 'aterre_hud2_v1';
let counter = 0;
export const uid = () => `w${Date.now().toString(36)}${(counter++).toString(36)}`;

export function make(type: string, x: number, y: number, profiles: Profile[] = ALL, opts: Record<string, string> = {}, variant = '', scale = 1): WidgetInst {
  return { id: uid(), type, x, y, scale, variant, profiles, opts };
}

/** Position effective d'un widget dans un mode : son ajustement propre s'il existe, sinon la base. */
export function posOf(w: WidgetInst, p: Profile | null): { x: number; y: number } {
  const o = p ? w.pos?.[p] : undefined;
  return o ? { x: o.x, y: o.y } : { x: w.x, y: w.y };
}

/** Identité d'un widget : sert à interdire deux fois le même widget dans un même mode. */
export function dupKey(w: WidgetInst): string {
  return [w.type, w.variant, w.opts.field ?? '', w.opts.fields ?? '', w.opts.title ?? ''].join('|');
}

/** Disposition par défaut : vitaux en bas à gauche (à pied / EVA), vaisseau en bas au centre, ATERRE en haut à droite. */
export function defaultLayout(): Hud2 {
  const foot: Profile[] = ['foot', 'eva'];
  const seat: Profile[] = ['seat'];
  return {
    v: 2, monitor: -1, opacity: 1, onlyWhenGame: true, theme: 'acier', clickThrough: true,
    widgets: [
      make('place', 1.2, 1.6),
      make('server', 25, 1.6),
      make('hangar', 81.5, 1.6),
      make('vault', 81.5, 21),
      make('timers', 81.5, 30),
      make('route', 81.5, 41),
      make('gauge', 1.2, 78, foot, { field: 'health' }, 'ring'),
      make('gauge', 8, 78, foot, { field: 'oxygen' }, 'ring'),
      make('gauge', 14.5, 80.5, foot, { field: 'hunger' }, 'bar'),
      make('gauge', 14.5, 85.5, foot, { field: 'thirst' }, 'bar'),
      make('readout', 1.2, 90, foot, { field: 'uec' }, 'mini'),
      make('readout', 41, 66, seat, { field: 'speed' }, 'big'),
      make('shields', 21, 66, seat),
      make('gauge', 33, 66, seat, { field: 'hull' }, 'ring'),
      make('quantum', 42.5, 84, seat),
      make('power', 57, 84, seat),
      make('weapons', 69.5, 84, seat),
      make('alerts', 81.5, 84, seat),
    ],
  };
}

export const loadHud2 = (): Hud2 => {
  const saved = lsGet<Partial<Hud2>>(HUD2_KEY, {});
  return {
    ...defaultLayout(),
    ...saved,
    widgets: Array.isArray(saved.widgets) && saved.widgets.length ? saved.widgets : defaultLayout().widgets,
  };
};
/** En mode démonstration (page de test sans le jeu), on reste sur la disposition par défaut. */
export const loadHud2For = (demo: boolean): Hud2 => (demo ? defaultLayout() : loadHud2());

/** Presets de HUD : dispositions prêtes par situation de jeu (modifiables après, comme tout HUD). */
export type PresetId = 'complet' | 'combat' | 'minier' | 'transport' | 'minimal';
export const HUD2_PRESETS: { id: PresetId; label: string; make: () => Hud2 }[] = [
  {
    id: 'complet', label: 'Complet (défaut)',
    make: () => defaultLayout(),
  },
  {
    id: 'combat', label: 'Combat',
    make: (): Hud2 => ({
      v: 2, monitor: -1, opacity: 1, onlyWhenGame: true, theme: 'acier', clickThrough: true,
      widgets: [
        make('status', 1.2, 1.6),
        make('alerts', 1.2, 62, ['seat']),
        make('gauge', 1.2, 78, ['seat'], { field: 'hull' }, 'ring'),
        make('shields', 8, 66, ['seat']),
        make('readout', 38, 66, ['seat'], { field: 'speed' }, 'big'),
        make('weapons', 50, 84, ['seat']),
        make('gauge', 66, 78, ['seat'], { field: 'h2_fuel' }, 'bar'),
        make('readout', 66, 84, ['seat'], { field: 'g_current' }, 'mini'),
        make('lamps', 78, 66, ['seat']),
      ],
    }),
  },
  {
    id: 'minier', label: 'Minier',
    make: (): Hud2 => ({
      v: 2, monitor: -1, opacity: 1, onlyWhenGame: true, theme: 'amber', clickThrough: true,
      widgets: [
        make('status', 1.2, 1.6),
        make('place', 1.2, 62, ['seat']),
        make('gauge', 1.2, 78, ['seat'], { field: 'hull' }, 'ring'),
        make('shields', 8, 66, ['seat']),
        make('readout', 38, 66, ['seat'], { field: 'speed' }, 'big'),
        make('gauge', 55, 78, ['seat'], { field: 'h2_fuel' }, 'bar'),
        make('gauge', 55, 84, ['seat'], { field: 'qt_fuel' }, 'bar'),
        make('quantum', 65, 84, ['seat']),
        make('alerts', 81.5, 84, ['seat']),
        make('hangar', 81.5, 1.6),
      ],
    }),
  },
  {
    id: 'transport', label: 'Transport / Hauling',
    make: (): Hud2 => ({
      v: 2, monitor: -1, opacity: 1, onlyWhenGame: true, theme: 'acier', clickThrough: true,
      widgets: [
        make('place', 1.2, 1.6),
        make('route', 1.2, 62, ['seat']),
        make('gauge', 1.2, 78, ['seat'], { field: 'hull' }, 'ring'),
        make('shields', 8, 66, ['seat']),
        make('readout', 38, 66, ['seat'], { field: 'speed' }, 'big'),
        make('gauge', 55, 78, ['seat'], { field: 'h2_fuel' }, 'bar'),
        make('quantum', 65, 84, ['seat']),
        make('power', 82, 84, ['seat']),
        make('alerts', 81.5, 66, ['seat']),
      ],
    }),
  },
  {
    id: 'minimal', label: 'Minimal',
    make: (): Hud2 => ({
      v: 2, monitor: -1, opacity: 1, onlyWhenGame: true, theme: 'acier', clickThrough: true,
      widgets: [
        make('place', 1.2, 1.6),
        make('readout', 38, 66, ['seat'], { field: 'speed' }, 'big'),
        make('gauge', 1.2, 78, ['foot', 'eva'], { field: 'health' }, 'ring'),
        make('shields', 8, 66, ['seat']),
      ],
    }),
  },
];

/** Export / partage : le HUD entier dans un fichier JSON. */
export interface HudExport { app: 'aterre-hud'; kind: 'hud-layout'; exported: string; hud: Hud2 }
export const exportHud = (cfg: Hud2): HudExport => ({ app: 'aterre-hud', kind: 'hud-layout', exported: new Date().toISOString(), hud: cfg });
export const parseHudExport = (text: string): Hud2 => {
  const j = JSON.parse(text) as Partial<HudExport> & Partial<Hud2>;
  if (j.app === 'aterre-hud' && j.kind === 'hud-layout' && j.hud) {
    const h = j.hud as Hud2;
    if (!Array.isArray(h.widgets)) throw new Error('HUD sans widgets');
    return h;
  }
  if (Array.isArray(j.widgets)) return j as Hud2;
  throw new Error('fichier non reconnu comme un HUD ATERRE');
};
export const saveHud2 = (s: Hud2) => lsSet(HUD2_KEY, s);

/** Le HUD v2 est-il activé ? (l'HUD classique 1.x reste disponible en secours) */
// Le HUD 2.0 est le seul HUD : plus de bascule hud2Enabled (clé conservée pour compat).

/** Profil courant déduit de la télémétrie (locomotion). null = jeu non lancé ou pas en partie. */
export function currentProfile(tel: TelSnapshot | null): Profile | null {
  if (!tel || tel.status !== 'connected' || tel.game_state !== 'in_game') return null;
  const name = (tel.values?.locomotion?.name ?? tel.fields?.locomotion ?? '').toUpperCase();
  if (name.includes('EVA')) return 'eva';
  if (name.includes('SEAT')) return 'seat';
  if (name.includes('FOOT')) return 'foot';
  return null; // locomotion inconnue : on affiche tout
}

/** Niveau d'alerte 0 (ok) .. 3 (critique) d'une valeur, d'après ses seuils officiels. */
export function levelOf(f: { num: number | null; frac: number | null; low: (number | null)[]; high: (number | null)[] } | null | undefined): number {
  if (!f) return 0;
  const v = f.frac !== null && f.frac !== undefined ? f.frac * 100 : f.num;
  if (v === null || v === undefined) return 0;
  const check = (limits: (number | null)[], rising: boolean): number => {
    const [w, d, c] = limits;
    let lvl = 0;
    if (w !== null && w !== undefined) {
      if (rising ? v >= w : v <= w) lvl = 1;
      if (d !== null && d !== undefined && (rising ? v >= d : v <= d)) lvl = 2;
      if (c !== null && c !== undefined && (rising ? v >= c : v <= c)) lvl = 3;
    }
    return lvl;
  };
  const lowLvl = check(f.low, false);
  const highLvl = check(f.high, true);
  return Math.max(lowLvl, highLvl);
}
