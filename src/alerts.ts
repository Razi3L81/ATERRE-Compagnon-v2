import { lsGet, lsSet } from './util';
import { Api } from './api';
import { lastTelemetry, TelFieldMeta, TelSnapshot } from './telemetry';
export type { TelFieldMeta } from './telemetry';

/* Alertes vocales et sonores du HUD : moteur alimenté par le flux télémétrie (250 ms),
 * synthèse vocale du navigateur (voix françaises en priorité, anglaises possibles),
 * annonces d'atterrissage, et réglages persistés. Tout est désactivable en un clic. */

export type AlertOp = 'below' | 'above' | 'on' | 'off';

export interface AlertRule {
  id: string;
  /** identifiant de champ du catalogue officiel (ex. « shields », « h2_fuel ») */
  field: string;
  op: AlertOp;
  /** seuil : fraction 0-1 pour les ratios, valeur brute pour les scalaires */
  threshold: number | null;
  message: string;
  voice: boolean;
  sound: boolean;
  cooldownMs: number;
  enabled: boolean;
}

export interface AlertsCfg {
  /** Interrupteur général : tout le vocal (et les sons) est coupé si false. */
  voice: boolean;
  rules: AlertRule[];
  /** Annonces d'atterrissage (altitude lue, vérifie le train, posé) */
  landing: boolean;
  voiceURI: string | null;
  rate: number;
  volume: number;
}

const CFG_KEY = 'aterre_alerts_v1';

export const ALERTS_DEFAULT: AlertsCfg = {
  voice: false, // désactivé par défaut : tout le monde n'aime pas le vocal
  rules: [],
  landing: false,
  voiceURI: null,
  rate: 1,
  volume: 1,
};

export const loadAlertsCfg = (): AlertsCfg => ({ ...ALERTS_DEFAULT, ...lsGet<Partial<AlertsCfg>>(CFG_KEY, {}) });
export const saveAlertsCfg = (c: AlertsCfg) => lsSet(CFG_KEY, c);

let cfg = loadAlertsCfg();
export const currentAlertsCfg = () => cfg;

export function setAlertsCfg(next: AlertsCfg) {
  cfg = next;
  saveAlertsCfg(cfg);
  applyVoicePrefs();
}

/* ------------------------------- Synthèse vocale ------------------------------- */

let frenchVoice: SpeechSynthesisVoice | null = null;
let pickedVoice: SpeechSynthesisVoice | null = null;

/** Voix : françaises d'abord, puis celles choisies explicitement (anglais…). */
export function listVoices(): { fr: SpeechSynthesisVoice[]; others: SpeechSynthesisVoice[] } {
  const all = window.speechSynthesis?.getVoices?.() ?? [];
  const fr = all.filter((v) => v.lang.toLowerCase().startsWith('fr'));
  const others = all.filter((v) => !v.lang.toLowerCase().startsWith('fr'));
  return { fr, others };
}

function applyVoicePrefs() {
  const voices = listVoices();
  frenchVoice = voices.fr[0] ?? voices.others[0] ?? null;
  pickedVoice = cfg.voiceURI ? (voices.fr.concat(voices.others).find((v) => v.voiceURI === cfg.voiceURI) ?? frenchVoice) : frenchVoice;
}

if (window.speechSynthesis) {
  applyVoicePrefs();
  // Les voix arrivent souvent de façon asynchrone dans WebView2
  window.speechSynthesis.onvoiceschanged = applyVoicePrefs;
}

/** Fait parler le compagnon (FR prioritaire). Ne fait rien si le vocal est coupé. */
export function speak(text: string, force = false) {
  if (!force && !cfg.voice) return;
  const synth = window.speechSynthesis;
  if (!synth) return;
  applyVoicePrefs();
  const u = new SpeechSynthesisUtterance(text);
  if (pickedVoice) u.voice = pickedVoice;
  u.lang = pickedVoice?.lang ?? 'fr-FR';
  u.rate = Math.min(2, Math.max(0.5, cfg.rate || 1));
  u.volume = Math.min(1, Math.max(0, cfg.volume ?? 1));
  synth.speak(u);
}

export function stopSpeaking() {
  window.speechSynthesis?.cancel();
}

/** Bip isolé (test dans les réglages). */
export function playBeep() {
  beep();
}

/** Bip court (WebAudio, aucun fichier requis). */
function beep() {
  try {
    const Ctx = window.AudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.type = 'sine'; osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.22 * (cfg.volume ?? 1), ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    osc.start(); osc.stop(ctx.currentTime + 0.36);
    osc.onended = () => void ctx.close();
  } catch { /* audio indisponible */ }
}

/* ------------------------------- Pack de voix (fichiers pré-générés, ex. Azure) -------------------------------
 * Format : { name, voice, lines: { id → dataURI mp3 } }. Importé depuis un fichier généré par
 * scripts/gen-voices-azure.ps1 (ou téléchargeable du site plus tard). Prioritaire sur la voix système ;
 * toute réplique absente du pack retombe sur la synthèse Windows. */

export interface VoicePack { name: string; voice: string; lines: Record<string, string> }
const PACK_KEY = 'aterre_voice_pack';
const PACK_REMOVED_KEY = 'aterre_voice_pack_removed';
// undefined = pas encore chargé. Chargement paresseux : un pack de plusieurs Mo ne doit pas
// être lu du localStorage (synchrone) au démarrage de CHAQUE fenêtre — c'était le boot de plomb.
let pack: VoicePack | null | undefined;
export function getVoicePack(): VoicePack | null {
  if (pack === undefined) pack = lsGet<VoicePack | null>(PACK_KEY, null);
  return pack;
}
export function setVoicePack(p: VoicePack | null) {
  pack = p;
  if (p) {
    lsSet(PACK_KEY, p);
    // Une installation (fichier ou site) réautorise l'auto-install à la prochaine mise à zéro.
    localStorage.removeItem(PACK_REMOVED_KEY);
  } else {
    localStorage.removeItem(PACK_KEY);
    // Le retrait est volontaire : ne pas réinstaller automatiquement le pack du site au prochain démarrage.
    localStorage.setItem(PACK_REMOVED_KEY, '1');
  }
}
let currentAudio: HTMLAudioElement | null = null;

/**
 * Installe silencieusement le pack de voix officiel depuis le site si aucun pack local n'est présent.
 * Le pack vit dans le localStorage (par machine) : sans ça, sur un nouveau PC, on retombe sur les
 * voix Windows sans comprendre pourquoi. Silencieux si le site est injoignable ou sans pack publié.
 */
export function ensureVoicePackFromSite(): void {
  if (getVoicePack() || localStorage.getItem(PACK_REMOVED_KEY) === '1') return;
  void Api.voicePacks().then((packs) => {
    if (!packs.length || getVoicePack()) return;
    const meta = packs[0]; // l'index du site est trié du plus récent au plus ancien
    return Api.voicePack(meta.id).then((j) => {
      const lines = j.lines ?? {};
      if (!Object.keys(lines).length || getVoicePack()) return;
      setVoicePack({ name: j.name ?? meta.name, voice: j.voice ?? meta.voice, lines });
    });
  }).catch(() => undefined);
}

/** Joue une réplique identifiée : fichier du pack s'il existe, sinon voix système. */
export function speakLine(id: string, fallbackText: string, force = false) {
  if (force || cfg.voice) {
    const data = getVoicePack()?.lines?.[id];
    if (data) {
      currentAudio?.pause();
      currentAudio = new Audio(data.startsWith('data:') ? data : `data:audio/mpeg;base64,${data}`);
      currentAudio.volume = Math.min(1, Math.max(0, cfg.volume ?? 1));
      void currentAudio.play().catch(() => speak(fallbackText, force));
      return;
    }
  }
  speak(fallbackText, force);
}

/* ------------------------------- Moteur d'alertes ------------------------------- */

const lastFired = new Map<string, number> ();

function fieldValue(t: TelSnapshot, field: string): { frac: number | null; num: number | null; on: boolean | null } | null {
  const v = t.values?.[field];
  if (!v || v.na) return null;
  return { frac: v.frac, num: v.num, on: v.on };
}

function ruleTriggered(t: TelSnapshot, r: AlertRule): boolean {
  const v = fieldValue(t, r.field);
  if (!v) return false;
  switch (r.op) {
    case 'below': {
      const x = v.frac ?? v.num;
      return x !== null && r.threshold !== null && x <= r.threshold;
    }
    case 'above': {
      const x = v.frac ?? v.num;
      return x !== null && r.threshold !== null && x >= r.threshold;
    }
    case 'on': return v.on === true;
    case 'off': return v.on === false;
  }
}

function fire(r: AlertRule, now: number) {
  const until = (lastFired.get(r.id) ?? 0) + r.cooldownMs;
  if (now < until) return;
  lastFired.set(r.id, now);
  if (r.sound) beep();
  if (r.voice) speakLine(r.id, r.message);
}

/** Alertes prêtes (créées d'après le catalogue réel : les ids changent avec les versions du jeu). */
export function suggestReadyAlerts(catalog: TelFieldMeta[]): AlertRule[] {
  const find = (longLabel: string): string | null => catalog.find((f) => f.long_label?.toLowerCase() === longLabel.toLowerCase() || f.id === longLabel)?.id ?? null;
  const shields = find('shields'), hull = find('hull'), h2 = find('h2_fuel'), qt = find('qt_fuel'),
    misl = find('ann_misl') ?? catalog.find((f) => f.id.startsWith('ann_misl'))?.id ?? null, oxy = find('oxygen');
  const mk = (field: string, op: AlertOp, threshold: number | null, message: string, id: string): AlertRule =>
    ({ id, field, op, threshold, message, voice: true, sound: op === 'on', cooldownMs: op === 'on' ? 15_000 : 30_000, enabled: true });
  const out: AlertRule[] = [];
  if (shields) out.push(mk(shields, 'below', 0.25, 'Boucliers à vingt-cinq pour cent', 'shields_25'));
  if (shields) out.push(mk(shields, 'below', 0.02, 'Boucliers à zéro !', 'shields_0'));
  if (hull) out.push(mk(hull, 'below', 0.25, 'Coque endommagée', 'hull_25'));
  if (h2) out.push(mk(h2, 'below', 0.25, 'Carburant bas', 'h2_25'));
  if (qt) out.push(mk(qt, 'below', 0.2, 'Réserve quantique basse', 'qt_20'));
  if (misl) out.push(mk(misl, 'on', null, 'Alerte missiles !', 'missiles'));
  if (oxy) out.push(mk(oxy, 'below', 0.3, 'Oxygène bas', 'oxygen_30'));
  return out;
}

/* ---------------------------- Annonces d'atterrissage ---------------------------- */

const LANDING_STEPS = [100, 75, 50, 35, 25, 20, 15, 10, 5];
let stepIndex = 0;
let gearWarned = false;
let tooFastWarned = false;
let wasLanded = false;

function landingCalls(t: TelSnapshot, now: number) {
  const alt = fieldValue(t, 'radar_alt') ?? fieldValue(t, 'alt');
  const altNum = alt?.num ?? null;
  const landed = fieldValue(t, 'is_landed')?.on === true;
  const gear = fieldValue(t, 'gear')?.on;
  const vsi = fieldValue(t, 'vsi')?.num ?? null;

  // Remise à zéro : en altitude ou après décollage
  if (altNum === null || altNum > 130 || (!landed && stepIndex >= LANDING_STEPS.length)) {
    if (landed !== wasLanded) wasLanded = landed;
    if (altNum !== null && altNum > 130) { stepIndex = 0; gearWarned = false; tooFastWarned = false; wasLanded = false; }
    return;
  }

  if (landed && !wasLanded) {
    wasLanded = true;
    speakLine('land_done', 'Posé');
    return;
  }
  if (landed) return;

  while (stepIndex < LANDING_STEPS.length && altNum <= LANDING_STEPS[stepIndex]) {
    const m = LANDING_STEPS[stepIndex];
    speakLine(`land_${m}`, stepIndex === 0 ? `${m} mètres` : String(m));
    stepIndex++;
    // Train : à 50 m et pas sorti → rappel
    if (m === 50 && gear === false && !gearWarned) {
      gearWarned = true;
      speakLine('land_gear', 'Vérifie le train d’atterrissage');
    }
    // Vitesse de descente excessive
    if (vsi !== null && vsi < -40 && !tooFastWarned) {
      tooFastWarned = true;
      speakLine('land_fast', 'Trop vite');
    }
    return; // une annonce par rafraîchissement
  }
}

/* ------------------------------- Boucle principale ------------------------------- */

let started = false;

/** Démarre le moteur (fenêtre principale uniquement). Les alertes ne sonnent que « en jeu ». */
export function startAlerts() {
  if (started) return;
  started = true;
  window.addEventListener('aterre-telemetry', () => {
    const t = lastTelemetry();
    if (!t) return;
    const now = Date.now();
    if (t.status === 'connected' && t.game_state === 'in_game') {
      for (const r of cfg.rules) if (r.enabled && ruleTriggered(t, r)) fire(r, now);
      if (cfg.landing) landingCalls(t, now);
      else { stepIndex = 0; gearWarned = false; tooFastWarned = false; wasLanded = false; }
    }
  });
  void ensureCatalog().catch(() => undefined);
}

let catalogPromise: Promise<TelFieldMeta[]> | null = null;
/** Catalogue officiel (cache : les ids des alertes prêtes sont résolus dessus). */
export function ensureCatalog(): Promise<TelFieldMeta[]> {
  if (!catalogPromise) {
    catalogPromise = import('./telemetry').then((m) => m.Tel.catalog());
  }
  return catalogPromise;
}

/** Test : fait parler une phrase d'exemple même si le vocal est coupé. */
export function testVoice() {
  // Démo prioritaire du pack : joue une vraie réplique pré-générée (OmniVoice/Azure) s'il est installé.
  speakLine('welcome', 'Alerte vocale du Compagnon ATERRE opérationnelle.', true);
}
