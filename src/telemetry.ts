import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { lsGet } from './util';

/* Télémétrie officielle du jeu (service local gRPC). Tout est lu par la partie Rust de l'app ;
   l'interface ne voit jamais la passphrase et rien n'est envoyé hors de l'ordinateur. */

export interface TelContract { title: string; giver: string; objective: string | null; done: number; total: number; ends_at_ms: number | null }

/** Une valeur de télémétrie complète (HUD 2.0) : texte formaté + données numériques pour les jauges. */
export interface TelField {
  label: string;
  /** scalar | ratio | gauge | enum | bool | count */
  kind: string;
  unit: string | null;
  text: string;
  num: number | null;
  max: number | null;
  frac: number | null;
  on: boolean | null;
  na: boolean;
  name: string | null;
  low: (number | null)[];
  high: (number | null)[];
}
export interface TelSnapshot {
  status: 'disconnected' | 'connecting' | 'connected' | 'unauthenticated';
  error: string | null;
  game_state: 'front_end' | 'loading' | 'in_game' | null;
  game_mode: string | null;
  menu_open: boolean;
  /** Nom du shard (serveur de jeu) quand le SDK l'expose, sinon null. */
  shard_name: string | null;
  shard_id: string | null;
  fields: Record<string, string>;
  /** Valeurs complètes (HUD 2.0) indexées par identifiant de champ du catalogue officiel. */
  values: Record<string, TelField>;
  contract: TelContract | null;
  action_count: number;
}
export interface TelAction { name: string; category: string; holdable: boolean }
export interface TelFieldMeta { id: string; label: string; long_label: string | null; kind: string; unit: string | null }

export const TEL_AUTO_KEY = 'aterre_tel_auto';
export const telAutoEnabled = () => lsGet<boolean>(TEL_AUTO_KEY, true);
export const TEL_PORT_KEY = 'aterre_tel_port';
export const telPort = (): number => { const p = Number(lsGet<number>(TEL_PORT_KEY, 2942)); return p >= 1024 && p <= 65535 ? p : 2942; };
export interface TelProbe { reachable: boolean; addr: string; detail: string }

let last: TelSnapshot | null = null;
export let lastPollError = '';
let timer: number | undefined;
export const lastTelemetry = (): TelSnapshot | null => last;

/** Chaque fenêtre s'abonne au flux unique diffusé par Rust (« aterre-tel », 250 ms) : une seule
    construction + sérialisation de l'instantané par cycle, quel que soit le nombre de fenêtres.
    (Avant : chaque fenêtre sondait `telemetry_snapshot` 4×/s et le thread UI sérialisait tout
    l'instantané ~30×/s — d'où les gelades du compagnon.) */
let telListened = false;
export function startTelemetryPolling(ms = 1000) {
  window.clearInterval(timer);
  if (!telListened) {
    telListened = true;
    void listen<TelSnapshot>('aterre-tel', (e) => {
      last = e.payload;
      lastPollError = '';
      window.dispatchEvent(new CustomEvent('aterre-telemetry'));
    });
  }
  // Amorçage : première trame immédiate, puis le flux Rust prend le relais.
  void (async () => {
    try {
      last = await invoke<TelSnapshot>('telemetry_snapshot');
      lastPollError = '';
    } catch (e) {
      lastPollError = String(e);
    }
    window.dispatchEvent(new CustomEvent('aterre-telemetry'));
  })();
}

export const Tel = {
  connect: (passphrase?: string, remember = false) => invoke<void>('telemetry_connect', { passphrase: passphrase ?? null, remember, port: telPort() }),
  probe: () => invoke<TelProbe>('telemetry_probe', { port: telPort() }),
  openGameFolder: () => invoke<string>('open_game_folder'),
  disconnect: () => invoke<void>('telemetry_disconnect'),
  forget: () => invoke<void>('telemetry_forget'),
  hasSaved: () => invoke<boolean>('telemetry_has_saved'),
  actions: () => invoke<TelAction[]>('telemetry_actions'),
  /** Catalogue des champs du SDK officiel (pour l'éditeur du HUD 2.0). */
  catalog: () => invoke<TelFieldMeta[]>('telemetry_catalog'),
  /** À n'appeler que sur un geste explicite du joueur (clic). */
  trigger: (action: string, holdMs?: number) => invoke<string>('telemetry_trigger', { action, holdMs: holdMs ?? null }),
};

/** Connexion automatique au lancement si une passphrase est déjà enregistrée. */
export async function autoConnect() {
  if (!telAutoEnabled()) return;
  try {
    if (await Tel.hasSaved()) await Tel.connect();
  } catch {
    /* le jeu n'est pas lancé ou la télémétrie est coupée : on réessaie via le client (reconnexion automatique) */
  }
}

export const FIELD_LABELS: Record<string, string> = {
  location: 'Lieu', location_system: 'Système', jurisdiction: 'Juridiction', armistice_zone: 'Zone d’armistice',
  veh_name: 'Vaisseau', veh_class: 'Classe', veh_manufacturer: 'Constructeur', uec: 'aUEC', crime_stat: 'Crime stat',
  operator_mode: 'Mode opérateur', qt_state: 'Quantum', qt_dest: 'Destination QT', qt_eta: 'ETA QT', qt_dist: 'Distance QT',
  speed: 'Vitesse', master_mode: 'Mode vaisseau',
};

/** Lignes de télémétrie à afficher dans le HUD selon les cases cochées (jamais envoyées ailleurs). */
export function hudTelemetryLines(t: TelSnapshot | null, show: Record<string, boolean>): string[] {
  if (!t || t.status !== 'connected' || t.game_state !== 'in_game') return [];
  const f = t.fields;
  const out: string[] = [];
  const join = (a: (string | undefined)[], sep: string) => a.filter(Boolean).join(sep);
  if (show['tel:place'] && (f.location || f.location_system)) out.push(`📍 ${join([f.location_system, f.location], ' › ')}`);
  if (show['tel:juris'] && (f.jurisdiction || f.armistice_zone)) out.push(`🏛 ${join([f.jurisdiction, f.armistice_zone && `armistice : ${f.armistice_zone}`], ' · ')}`);
  if (show['tel:vehicle'] && f.veh_name) out.push(`🚀 ${f.veh_name}`);
  if (show['tel:mode'] && (f.master_mode || f.operator_mode)) out.push(`⚙ ${join([f.master_mode, f.operator_mode], ' · ')}`);
  if (show['tel:qt'] && f.qt_state && !/^(idle|off|inactive)$/i.test(f.qt_state.trim())) out.push(`⚡ ${join([f.qt_state, f.qt_dest && `→ ${f.qt_dest}`, f.qt_eta, f.qt_dist], ' · ')}`);
  if (show['tel:speed'] && f.speed) out.push(`➤ ${f.speed}`);
  if (show['tel:uec'] && f.uec) out.push(`💰 ${f.uec}`);
  if (show['tel:crime'] && f.crime_stat) out.push(`⚖ crime stat ${f.crime_stat}`);
  if (show['tel:contract'] && t.contract?.objective) out.push(`🎯 ${t.contract.objective}${t.contract.total ? ` (${t.contract.done}/${t.contract.total})` : ''}`);
  return out;
}
