import { cached, getJson } from './api';

/** Une source de traduction communautaire. Le Compagnon la télécharge là où elle est publiée, sans la copier ni la modifier. */
export interface TranslationSource {
  id: string;
  label: string;
  language: string;      // dossier de langue du jeu, ex. french_(france)
  lang_label: string;
  url: string;           // https uniquement, hôte de confiance
  homepage: string;
  license: string;
  credit: string;
  note?: string;
}

const RAW = 'https://raw.githubusercontent.com';
const DYMERZ = (lang: string) => `${RAW}/Dymerz/StarCitizen-Localization/main/data/Localization/${lang}/global.ini`;
const DYMERZ_HOME = 'https://github.com/Dymerz/StarCitizen-Localization';

/** Liste intégrée (utilisée si le site n'en propose pas d'autre). */
export const DEFAULT_SOURCES: TranslationSource[] = [
  {
    id: 'scefra-fr', label: 'SCEFRA — traduction française communautaire', language: 'french_(france)', lang_label: 'Français',
    url: `${RAW}/SPEED0U/Scefra/main/french_(france)/global.ini`, homepage: 'https://github.com/SPEED0U/Scefra',
    license: 'CC BY-NC-ND 4.0', credit: 'SPEED0U / SCEFRA',
    note: 'Installé tel quel : la licence interdit toute modification du fichier. Corrections collaboratives sur pontoon.scefra.fr.',
  },
  {
    id: 'fplantinet-fr', label: 'Français enrichi (mis à jour chaque nuit)', language: 'french_(france)', lang_label: 'Français',
    url: `${RAW}/fplantinet/starcitizen-traduction-fr/main/dist/global.ini`, homepage: 'https://github.com/fplantinet/starcitizen-traduction-fr',
    license: 'MIT', credit: 'fplantinet — d’après Dymerz, BeltaKoda (ScCompLangPackRemix), ExoAE (ScCompLangPack), StarStrings',
    note: 'Traduction française + préfixes de classification des composants + infos de récompenses de missions.',
  },
  {
    id: 'dymerz-fr', label: 'Dymerz — français (traduction.circuspes.fr)', language: 'french_(france)', lang_label: 'Français',
    url: DYMERZ('french_(france)'), homepage: DYMERZ_HOME, license: 'MIT', credit: 'Dymerz et contributeurs',
    note: 'Peut être en retard sur la dernière version du jeu (voir le README de la source).',
  },
  {
    id: 'starstrings-en', label: 'StarStrings — anglais amélioré (points de réputation des missions)', language: 'english', lang_label: 'English (amélioré)',
    url: `${RAW}/MrKraken/StarStrings/master/src/For_Players/Data/Localization/english/global.ini`, homepage: 'https://github.com/MrKraken/StarStrings',
    license: 'Non précisée (fichier communautaire)', credit: 'MrKraken et contributeurs (d’après ExoAE / ScCompLangPack)',
    note: 'Texte du jeu en anglais, enrichi : points de réputation de toutes les missions (titre et description), brevets requis, cooldowns, classification des composants. Régénéré à chaque patch : revérifie après une mise à jour du jeu.',
  },
  { id: 'dymerz-de', label: 'Dymerz — Deutsch', language: 'german_(germany)', lang_label: 'Deutsch', url: DYMERZ('german_(germany)'), homepage: DYMERZ_HOME, license: 'MIT', credit: 'Dymerz et contributeurs' },
  { id: 'dymerz-pt', label: 'Dymerz — Português (Brasil)', language: 'portuguese_(brazil)', lang_label: 'Português', url: DYMERZ('portuguese_(brazil)'), homepage: DYMERZ_HOME, license: 'MIT', credit: 'Dymerz et contributeurs' },
  { id: 'dymerz-it', label: 'Dymerz — Italiano', language: 'italian_(italy)', lang_label: 'Italiano', url: DYMERZ('italian_(italy)'), homepage: DYMERZ_HOME, license: 'MIT', credit: 'Dymerz, GattoMatto, MrRevo' },
  { id: 'dymerz-es', label: 'Dymerz — Español (España)', language: 'spanish_(spain)', lang_label: 'Español', url: DYMERZ('spanish_(spain)'), homepage: DYMERZ_HOME, license: 'MIT', credit: 'Dymerz et contributeurs' },
  { id: 'dymerz-tr', label: 'Dymerz — Türkçe', language: 'turkish_(turkey)', lang_label: 'Türkçe', url: DYMERZ('turkish_(turkey)'), homepage: DYMERZ_HOME, license: 'MIT', credit: 'Dymerz et contributeurs' },
  { id: 'dymerz-ko', label: 'Dymerz — 한국어', language: 'korean_(south_korea)', lang_label: '한국어', url: DYMERZ('korean_(south_korea)'), homepage: DYMERZ_HOME, license: 'MIT', credit: 'Dymerz et contributeurs' },
];

/** Liste choisie sur le site (Réglages → ATERRE Compagnon) ; sinon liste intégrée. */
export async function loadSources(): Promise<TranslationSource[]> {
  try {
    const r = await cached<{ sources: TranslationSource[] }>('translations', 30 * 60_000, () => getJson('/aterre/v1/app-translations'));
    if (r.data.sources?.length) return r.data.sources;
  } catch {
    /* plugin Bridge ancien ou site injoignable */
  }
  return DEFAULT_SOURCES;
}
