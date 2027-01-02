import { Api, AppModule } from './api';
import { lsGet, lsSet } from './util';

/** Menu de secours (site injoignable ou plugin App Bridge ancien). */
export const FALLBACK_MODULES: AppModule[] = [
  { id: 'ships', label: 'Prix des vaisseaux', type: 'native' },
  { id: 'loot', label: 'Loot', type: 'native' },
  { id: 'timers', label: 'Timers & HUD', type: 'native' },
  { id: 'versetime', label: 'Verse Time', type: 'native' },
  { id: 'wikelo', label: 'Wikelo’s Emporium', type: 'native' },
  { id: 'loaners', label: 'Vaisseaux & Loaners', type: 'native' },
  { id: 'agence', label: 'L’agence', type: 'native' },
  { id: 'telemetry', label: 'Télémétrie', type: 'native' },
  { id: 'logbook', label: 'Journal de bord', type: 'native' },
  { id: 'craft', label: 'Craft', type: 'native' },
  { id: 'reputation', label: 'Réputations', type: 'native' },
  { id: 'gametools', label: 'Traduction & Cache', type: 'native' },
];

const HIDDEN_KEY = 'aterre_hidden_modules';
const MODULES_CACHE_KEY = 'aterre_modules_cache';
export const hiddenModules = (): string[] => lsGet<string[]>(HIDDEN_KEY, []);
export const setHiddenModules = (ids: string[]) => lsSet(HIDDEN_KEY, ids);

/** Filtres personnels : masquage + fusion « Prix des vaisseaux » dans « Vaisseaux & Loaners ». */
function applyModuleRules(list: AppModule[]): AppModule[] {
  const hidden = new Set(hiddenModules());
  const out = list.filter((m) => !hidden.has(m.id));
  // « Prix des vaisseaux » et « Vaisseaux & Loaners » : mêmes données (boutiques en jeu),
  // un seul module dans le menu de l'app — les prix deviennent un onglet de la vue Loaners.
  // Si « Prix des vaisseaux » est masqué dans les Réglages, l'onglet Prix disparaît aussi.
  return out.some((m) => m.id === 'loaners') ? out.filter((m) => m.id !== 'ships') : out;
}

/** Menu affiché sans attendre le site : dernier menu connu, sinon liste de secours. */
export function cachedModules(): AppModule[] {
  return applyModuleRules(lsGet<AppModule[] | null>(MODULES_CACHE_KEY, null) ?? FALLBACK_MODULES);
}

/** Module « Loaners » : renommé « Vaisseaux & Loaners », UI native de l'app alimentée par le plugin
 *  WordPress ATERRE – Loaners RSI 2.0 (API /aterre-loaners/v1/...). */

/** Modules proposés par le site (réglage WordPress « ATERRE Compagnon »), avant masquage personnel. */
export async function loadOfferedModules(): Promise<AppModule[]> {
  try {
    // Course avec un chrono de 4 s : un site lent ou injoignable ne doit jamais bloquer l'interface.
    const r = await Promise.race([
      Api.modules(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('délai dépassé (4 s)')), 4000)),
    ]);
    const list = r.data.modules ?? [];
    if (list.length) {
      // Les modules natifs ajoutés par une nouvelle version de l'app doivent rester
      // visibles même si le plugin du site est plus ancien et ne les connaît pas.
      const missing = FALLBACK_MODULES.filter((f) => !list.some((m) => m.id === f.id));
      const merged = [...list, ...missing];
      lsSet(MODULES_CACHE_KEY, merged);
      return merged;
    }
  } catch {
    /* hors-ligne, délai dépassé ou plugin ancien */
  }
  return FALLBACK_MODULES;
}

export async function loadVisibleModules(): Promise<AppModule[]> {
  return applyModuleRules(await loadOfferedModules());
}
