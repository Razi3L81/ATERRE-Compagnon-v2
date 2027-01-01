// Génère un aperçu statique de la page du hub mobile (depuis mobile_page.rs) pour html_preview.
// Usage : node scripts/hub-preview.mjs [vol|pwr|armes|cmds|info|pair]
import fs from 'fs';
const src = fs.readFileSync('src-tauri/src/mobile_page.rs', 'utf8');
const m = src.match(/pub const PAGE: &str = r##"([\s\S]*?)"##;/);
if (!m) { console.error('PAGE non trouvé'); process.exit(1); }
let page = m[1];
// Données de démo + appairage auto, injectés EN FIN de script (après toutes les déclarations)
const tail = `
/* ---- aperçu (hors serveur) ---- */
const DEMO = { values: {
  veh_name: { text: 'C2 Hercules' }, location: { text: 'Area18, ArcCorp' }, master_mode: { text: 'Nav' },
  hull: { text: '100 %', frac: 1 }, speed: { text: '215' }, alt: { text: '1 240' },
  shield_front: { text: '92 %', frac: .92 }, shield_back: { text: '100 %', frac: 1 },
  shield_left: { text: '38 %', frac: .38 }, shield_right: { text: '0 %', frac: 0 },
  h2_fuel: { text: '64 %', frac: .64 }, qt_fuel: { text: '41 %', frac: .41 },
  pwr_weapons: { num: 3, max: 4 }, pwr_shields: { num: 2, max: 4 }, pwr_engines: { num: 4, max: 4 },
  pwr_all: { text: '66 %' }, main_ms: { text: '82' },
  ann_shld: { on: true, text: 'face droite' },
  wpn_decoys: { text: '8' }, wpn_ready_count: { text: '2' }, wpn_total_count: { text: '3' },
  qt_state: { text: 'Spooling' }, qt_dest: { text: 'Everus Harbor' }, qt_dist: { text: '23 400 km' },
  qt_eta: { text: '1:42' },
  heading: { text: '274°' }, vsi: { text: '-12' }, g_current: { text: '1,2' },
  seat_name: { text: 'Pilote' }, crew_role: { text: 'Capitaine' },
  health: { text: '100 %' }, oxygen: { text: '95 %' } } };
GAME_ACTIONS = [
  { name: 'v_lights', category: 'LIGHTS_CONTROLLER' }, { name: 'v_toggle_all_doors', category: 'SEAT_GENERAL' },
  { name: 'v_eject', category: 'SEAT_GENERAL' }, { name: 'v_flightready', category: 'SEAT_GENERAL' },
  { name: 'mobiglas', category: 'PLAYER' },
];
FIELDS = [
  { id: 'hull', label: 'Hull', long_label: 'Intégrité de la coque', kind: 'ratio' },
  { id: 'speed', label: 'Speed', long_label: 'Vitesse', kind: 'scalar', unit: 'm/s' },
  { id: 'ann_shld', label: 'ANN SHLD', long_label: 'Alerte boucliers', kind: 'bool' },
];
APPDATA = {
  route: {
    commodity: 'Laranite', profit: 128400, roi: 34, idx: 1, arrived: true, done: false,
    stops: [
      { name: 'Area18 — Administration', alt: ['Terminal 1'], actions: ['Acheter 120 SCU', 'Charger la soute'] },
      { name: 'Everus Harbor', alt: ['Terminal', 'Bay 12'], actions: ['Vendre tout'] },
      { name: 'Port Olisario', alt: ['Hangar'], actions: ['Retour à vide'] },
    ],
  },
  runs: { today: 2, week: 11, count: 43 },
};
// court-circuite le SSE et l'appairage réseau
startSse = function() { lastSnapshot = DEMO; render(DEMO); return; };
loadLayout = async function() { LAYOUT = null; };
loadGameActions = function() {};
loadFields = function() {};
loadAppData = function() {};
paired = true;
$('conn').style.display = 'none'; $('dash').style.display = 'block'; $('tabs').style.display = 'flex';
render(DEMO); paintPages(); renderWidgets();
const VIEW = '${process.argv[2] || 'vol'}';
if (VIEW !== 'pair' && VIEW !== 'edit') {
  const names = (LAYOUT || DEFAULT_LAYOUT).pages.map(p => p.name.toLowerCase());
  const want = { vol: 'vol', pwr: 'puissance', armes: 'armes', trajet: 'trajet' }[VIEW];
  const i = names.indexOf(want);
  if (i > 0) { curPage = i; paintPages(); renderWidgets(); }
}
if (VIEW === 'edit') { $('editBtn').click(); }
</script>`;
page = page.replace('</script>', tail);
fs.writeFileSync('hub-preview.html', page);
console.log('hub-preview.html écrit (' + page.length + ' octets, vue: ' + (process.argv[2] || 'vol') + ')');
