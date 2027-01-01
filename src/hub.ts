/* Hub mobile « ATERRE Cockpit » — le téléphone/tablette sert de tableau de bord déporté.
   Le compagnon fait tourner un petit serveur HTTP sur le réseau local (mobile_server.rs) ;
   le mobile ouvre la page, saisit le code d'appairage affiché ici, puis reçoit la télémétrie
   en direct et peut envoyer les touches cockpit (mêmes binds que le widget HUD). */

import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { mergeBinds, bindsRead, type MergedBind } from './binds';
import { loadRoute, loadRuns, runsStats } from './route';
import { lsGet, lsSet } from './util';

export interface HubStatus {
  enabled: boolean;
  port: number;
  code: string;
  ips: string[];
  paired_count: number;
  action_count: number;
  recent_actions: string[];
}

/** Boutons du panneau « Commandes » du mobile (mêmes actions que le widget cockpit du HUD).
 *  Uniquement des actions existant dans le SDK de télémétrie : « v_autoland » a été retirée
 *  (le jeu la refuse avec « action inconnue »), remplacée par l'éjection siège pilote. */
const COCKPIT_BUTTONS: { action: string; label: string }[] = [
  { action: 'v_toggle_landing_system', label: 'Train' },
  { action: 'v_lights', label: 'Lumières' },
  { action: 'v_toggle_all_doors', label: 'Portes' },
  { action: 'v_toggle_all_doorlocks', label: 'Verrouiller' },
  { action: 'v_toggle_all_portlocks', label: 'Ports armes/compo.' },
  { action: 'v_flightready', label: 'Prêt au vol' },
  { action: 'v_light_amplification_toggle', label: 'Ampli. lum.' },
  { action: 'v_eject', label: 'Éjecter' },
];

export const hubEnabled = (): boolean => lsGet<boolean>('aterre_hub_enabled', false);

/* Données métier (trajet en cours + stats de courses) poussées au hub pour la page TRAJET
   du cockpit mobile — remplace le push vers le site de l'ex-« Second écran ». */
export function startAppDataSync(): void {
  const push = () => {
    if (!hubEnabled()) return;
    const route = loadRoute();
    const runs = loadRuns();
    const st = runsStats();
    const data = {
      route: route ? {
        commodity: route.commodity, profit: route.profit, roi: route.roi,
        idx: route.idx, arrived: route.arrived, done: route.done,
        stops: route.stops.map((s) => ({ name: s.name, alt: s.alt, actions: s.actions })),
      } : null,
      runs: { today: st.today, week: st.week, count: st.count },
    };
    void invoke('hub_data_push', { data }).catch(() => undefined);
  };
  push();
  window.setInterval(push, 10_000);
  window.addEventListener('aterre-route-changed', push);
}

/** Layout des pages du dashboard (source de vérité côté PC). */
export const loadHubLayout = (): unknown => lsGet<unknown>('aterre_hub_layout', null);
export const saveHubLayout = (layout: unknown) => {
  lsSet('aterre_hub_layout', layout);
  void invoke('hub_layout_push', { layout }).catch(() => undefined);
};

/** Au démarrage : pousse le layout stocké au hub, et reflète les éditions faites sur mobile. */
export function hubSyncLayout(): void {
  const saved = loadHubLayout();
  if (saved) void invoke('hub_layout_push', { layout: saved }).catch(() => undefined);
  void listen<unknown>('hub-layout', (e) => {
    if (e.payload) lsSet('aterre_hub_layout', e.payload);
  }).catch(() => undefined);
}

/** URL à ouvrir sur le mobile (première IP locale). */
export function hubUrl(st: HubStatus): string | null {
  const ip = st.ips[0];
  return ip ? `http://${ip}:${st.port}/` : null;
}

export async function hubStatus(): Promise<HubStatus> {
  return invoke<HubStatus>('hub_status');
}

export async function hubSetEnabled(on: boolean): Promise<HubStatus> {
  lsSet('aterre_hub_enabled', on);
  return invoke<HubStatus>('hub_set_enabled', { enabled: on });
}

/** Joli libellé d'une touche SC (« np_5 » → « Num 5 »). */
const prettyKey = (k: string): string => (k.startsWith('np_') ? 'Num ' + k.slice(3) : k.toUpperCase());

/** Pousse au hub le catalogue d'actions cockpit (fusion perso/défaut, comme le widget HUD). */
export async function hubPushActions(): Promise<number> {
  const dir = lsGet<string>('aterre_binds_dir', '');
  if (!dir) return 0;
  const set = await bindsRead(dir);
  const catalog = new Map<string, MergedBind>(mergeBinds(set.files, null).map((b) => [b.action, b]));
  const actions = COCKPIT_BUTTONS
    .map(({ action, label }) => {
      const b = catalog.get(action);
      if (!b?.key) return null;
      return {
        action,
        label,
        hint: [b.mods.filter((m) => m.toLowerCase() !== 'kb1').map(prettyKey), prettyKey(b.key)].flat().filter(Boolean).join('+'),
        mods: b.mods,
        key: b.key,
      };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null);
  await invoke('hub_set_actions', { actions });
  return actions.length;
}
