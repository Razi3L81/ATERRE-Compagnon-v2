// Banc de test : éditeur avec stubs (aucun Tauri) — pour déboguer le rendu réel.
export interface TelSnapshot { values: Record<string, any> }
export interface TelFieldMeta { id: string; label: string; long_label: string | null; kind: string; unit: string | null }

const FIELDS: TelFieldMeta[] = [
  { id: 'hull', label: 'Coque', long_label: 'Intégrité de la coque', kind: 'ratio', unit: '%' },
  { id: 'h2_fuel', label: 'H2', long_label: 'Hydrogène', kind: 'ratio', unit: '%' },
  { id: 'qt_fuel', label: 'QT', long_label: 'Carburant quantum', kind: 'ratio', unit: '%' },
  { id: 'speed', label: 'Vitesse', long_label: 'Vitesse', kind: 'scalar', unit: 'm/s' },
  { id: 'qt_eta', label: 'ETA', long_label: 'Arrivée quantum', kind: 'scalar', unit: 's' },
  { id: 'qt_state', label: 'QT état', long_label: 'État du quantum', kind: 'enum', unit: null },
  { id: 'qt_dest', label: 'Destination', long_label: 'Destination quantum', kind: 'enum', unit: null },
  { id: 'wpn_ready_count', label: 'Armes prêtes', long_label: 'Armes prêtes au tir', kind: 'count', unit: null },
  { id: 'wpn_total_count', label: 'Armes totales', long_label: 'Armes installées', kind: 'count', unit: null },
  { id: 'wpn_decoys', label: 'Leurres', long_label: 'Leurres restants', kind: 'count', unit: null },
  { id: 'shield_level', label: 'Boucliers', long_label: 'Niveau de bouclier', kind: 'ratio', unit: '%' },
];

const ACTIONS = [
  { name: 'v_power_set_shields_on', category: 'SPACESHIP_POWER' },
  { name: 'v_power_set_shields_off', category: 'SPACESHIP_POWER' },
  { name: 'v_power_toggle_shields', category: 'SPACESHIP_POWER' },
  { name: 'v_lights', category: 'LIGHTS_CONTROLLER' },
  { name: 'v_eject', category: 'PLAYER' },
  { name: 'v_flightready', category: 'PLAYER' },
];

let snap: TelSnapshot = { values: {
  hull: { frac: .8, num: 80, text: '80 %' },
  h2_fuel: { frac: .64, num: 64, text: '64 %' },
  qt_fuel: { frac: .41, num: 41, text: '41 %' },
  speed: { num: 215, text: '215' },
  qt_eta: { num: 102, text: '1:42' },
  qt_state: { num: 0, text: 'idle' },
  qt_dest: { num: 0, text: 'Area18' },
  wpn_ready_count: { num: 3, text: '3' },
  wpn_total_count: { num: 5, text: '5' },
  wpn_decoys: { num: 8, text: '8' },
  shield_level: { frac: .5, num: 50, text: '50 %' },
}};

export const lastTelemetry = () => snap;
export function setField(id: string, v: any) { snap.values[id] = v; }
export const Tel = {
  catalog: async () => FIELDS,
  actions: async () => ACTIONS,
  trigger: async (a: string) => { (window as any).__triggers = ((window as any).__triggers || []); (window as any).__triggers.push(a); return 'ok'; },
};
// télémétrie "live" : petit drift
setInterval(() => {
  const s = (Math.random() - .5) * 6;
  snap.values.speed = { num: Math.max(0, 215 + s), text: String(Math.round(215 + s)) };
  window.dispatchEvent(new CustomEvent('aterre-telemetry'));
}, 250);
