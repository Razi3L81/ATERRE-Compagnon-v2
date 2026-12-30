// Génère un aperçu statique de la page du hub mobile (depuis mobile_server.rs) pour html_preview.
import fs from 'fs';
const src = fs.readFileSync('src-tauri/src/mobile_server.rs', 'utf8');
const m = src.match(/const PAGE_HEAD: &str = r##"([\s\S]*?)"##;/);
if (!m) { console.error('PAGE_HEAD non trouvé'); process.exit(1); }
let page = m[1];
const a = src.match(/const ACTIONS_JSON: &str = r#"([\s\S]*?)"#;/);
const actions = a ? a[1] : '[]';
page = page.replace('</head>', '<script type="application/json" id="actions-def">' + actions + '</script></head>');
// Aperçu : appairage auto + télémétrie de démo (pas de SSE)
page = page.replace('let token = ', `const DEMO = { values: {
  veh_name: { text: 'C2 Hercules' }, location: { text: 'Area18, ArcCorp' }, master_mode: { text: 'Nav' },
  shields: { text: '82 %', frac: .82 }, hull: { text: '100 %', frac: 1 }, speed: { text: '215' },
  h2_fuel: { text: '64 %', frac: .64 }, qt_fuel: { text: '41 %', frac: .41 } } };
let token = `);
page = page.replace("function startSse() {", "function startSse() { render(DEMO); return;");
page = page.replace("$('pair').addEventListener('submit'", "paired = true; enter(); void 0; $('pair').addEventListener('submit'");
fs.writeFileSync('hub-preview.html', page);
console.log('hub-preview.html écrit (' + page.length + ' octets)');
