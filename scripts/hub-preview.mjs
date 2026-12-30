// Génère un aperçu statique de la page du hub mobile (depuis mobile_server.rs) pour html_preview.
// Usage : node scripts/hub-preview.mjs [vol|pwr|armes|cmds|info|pair]
import fs from 'fs';
const src = fs.readFileSync('src-tauri/src/mobile_server.rs', 'utf8');
const m = src.match(/const PAGE_HEAD: &str = r##"([\s\S]*?)"##;/);
if (!m) { console.error('PAGE_HEAD non trouvé'); process.exit(1); }
let page = m[1];
const a = src.match(/const ACTIONS_JSON: &str = r#"([\s\S]*?)"#;/);
page = page.replace('__ACTIONS_JSON__', a ? a[1] : '[]');
const DEMO = `const DEMO = { values: {
  veh_name: { text: 'C2 Hercules' }, location: { text: 'Area18, ArcCorp' }, master_mode: { text: 'Nav' },
  hull: { text: '100 %', frac: 1 }, speed: { text: '215' }, alt: { text: '1 240' },
  shield_front: { text: '92 %', frac: .92 }, shield_back: { text: '100 %', frac: 1 },
  shield_left: { text: '38 %', frac: .38 }, shield_right: { text: '0 %', frac: 0 },
  h2_fuel: { text: '64 %', frac: .64 }, qt_fuel: { text: '41 %', frac: .41 },
  pwr_weapons: { num: 3, max: 4 }, pwr_shields: { num: 2, max: 4 }, pwr_engines: { num: 4, max: 4 },
  main_ms: { text: '82 °C' }, pwr_coolers: { text: '61 °C' },
  ann_shld: { on: true, text: 'face droite' },
  wpn_decoys: { text: '8' }, wpn_ready_count: { text: '2' }, wpn_total_count: { text: '3' },
  qt_state: { text: 'Spooling' }, qt_dest: { text: 'Everus Harbor' }, qt_dist: { text: '23 400 km' },
  qt_eta: { text: '1:42' }, qt_spool: { text: '78 %' },
  heading: { text: '274°' }, vsi: { text: '-12' }, g_current: { text: '1,2' },
  seat_name: { text: 'Pilote' }, crew_role: { text: 'Capitaine' },
  health: { text: '100 %' }, oxygen: { text: '95 %' } } };
let token = `;
page = page.replace('let token = ', DEMO);
page = page.replace('function startSse() {', 'function startSse() { render(DEMO); return;');
page = page.replace("$('pair').addEventListener('submit'", "paired = true; enter(); void 0; $('pair').addEventListener('submit'");
// Aperçu du panneau d'actions : démo injectée à la déclaration, le fetch réel est désactivé
const demoActions = `let GAME_ACTIONS = [
  { name: 'v_lights', category: 'LIGHTS_CONTROLLER' }, { name: 'v_lights_off', category: 'LIGHTS_CONTROLLER' },
  { name: 'v_toggle_all_doors', category: 'SEAT_GENERAL' }, { name: 'v_toggle_all_doorlocks', category: 'SEAT_GENERAL' },
  { name: 'v_eject', category: 'SEAT_GENERAL' }, { name: 'v_flightready', category: 'SEAT_GENERAL' },
  { name: 'mobiglas', category: 'PLAYER' }, { name: 'emote_cheer', category: 'PLAYER_EMOTES' },
  { name: 'qt_spool', category: 'QUANTUM' }, { name: 'qt_jump', category: 'QUANTUM' },
];`;
page = page.replace('let GAME_ACTIONS = [];', demoActions);
page = page.replace("fetch('/actions?t=' + encodeURIComponent(token))", "Promise.reject() // aperçu : pas de serveur");
// Appel du rendu de la liste d'actions + clic de vue, en toute fin de script (après tous les handlers)
const view = process.argv[2] || 'vol';
page = page.replace('</script>', `paintActList($('act-search').value);
if ('${view}' !== 'pair') document.querySelector('#tabs [data-tab="${view}"]').click();
</script>`);
fs.writeFileSync('hub-preview.html', page);
console.log('hub-preview.html écrit (' + page.length + ' octets, vue: ' + view + ')');
