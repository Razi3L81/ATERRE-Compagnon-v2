mod diag;
pub mod binds;
pub mod keys;
mod hud_windows;
mod hotkeys;
mod gametools;
mod gametools_core;
mod screenshots;
mod logbook;
mod telemetry;
mod telemetry_core;
mod stream_server;
pub mod mobile_binds;
mod mobile_server;
pub mod mobile_page;

use keyring::Entry;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, PoisonError};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const SERVICE_NAME: &str = "fr.aterre.compagnon";

/// true = le HUD laisse passer les clics vers Star Citizen
pub(crate) static CLICK_THROUGH: AtomicBool = AtomicBool::new(true);

/// Mobiglas ouvert (détecté par F1/F2/F11/Échap et boutons manette quand Star Citizen est au premier plan)
static MOBI_OPEN: AtomicBool = AtomicBool::new(false);
/// Le HUD était visible à l'ouverture du mobiglas : le réafficher à sa fermeture
static MOBI_HID_HUD: AtomicBool = AtomicBool::new(false);
/// Capture en cours (réglages) : horodatage du début de capture (0 = off) — expire automatiquement
/// après 20 s pour que le détecteur de mobiglas ne reste jamais en pause.
static MOBI_CAPTURE_AT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
fn mobi_capture_active() -> bool {
    let at = MOBI_CAPTURE_AT.load(Ordering::Relaxed);
    at != 0 && std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64 - at < 20_000).unwrap_or(false)
}

/// Touches écoutées pour le mobiglas : codes VK clavier + boutons manette/joystick (gilrs).
struct MobiKeys(Mutex<(Vec<u16>, Vec<gilrs::Button>)>);

/// Dernière erreur d'initialisation gilrs (None = OK ou pas encore tenté) — pour le diagnostic.
static PAD_INIT_ERR: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

#[derive(Clone, serde::Deserialize)]
struct MobiKeysCfg { kb: Vec<String>, pad: Vec<String> }

fn pad_button_from_name(n: &str) -> Option<gilrs::Button> {
    use gilrs::Button as B;
    Some(match n.to_ascii_uppercase().as_str() {
        "SOUTH" | "A" | "CROSS" => B::South,
        "EAST" | "B" | "CIRCLE" => B::East,
        "NORTH" | "X" | "SQUARE" => B::North,
        "WEST" | "Y" | "TRIANGLE" => B::West,
        "LT" | "LEFTTRIGGER" => B::LeftTrigger,
        "LT2" | "LEFTTRIGGER2" => B::LeftTrigger2,
        "RT" | "RIGHTTRIGGER" => B::RightTrigger,
        "RT2" | "RIGHTTRIGGER2" => B::RightTrigger2,
        "SELECT" | "BACK" | "SHARE" => B::Select,
        "START" | "OPTIONS" => B::Start,
        "MODE" | "GUIDE" => B::Mode,
        "L3" | "LEFTTHUMB" => B::LeftThumb,
        "R3" | "RIGHTTHUMB" => B::RightThumb,
        "DPADUP" => B::DPadUp,
        "DPADDOWN" => B::DPadDown,
        "DPADLEFT" => B::DPadLeft,
        "DPADRIGHT" => B::DPadRight,
        _ => return None,
    })
}

fn pad_button_name(b: gilrs::Button) -> &'static str {
    use gilrs::Button as B;
    match b {
        B::South => "South", B::East => "East", B::North => "North", B::West => "West",
        B::LeftTrigger => "LeftTrigger", B::LeftTrigger2 => "LeftTrigger2",
        B::RightTrigger => "RightTrigger", B::RightTrigger2 => "RightTrigger2",
        B::Select => "Select", B::Start => "Start", B::Mode => "Mode",
        B::LeftThumb => "LeftThumb", B::RightThumb => "RightThumb",
        B::DPadUp => "DpadUp", B::DPadDown => "DpadDown", B::DPadLeft => "DpadLeft", B::DPadRight => "DpadRight",
        _ => "Unknown",
    }
}

#[tauri::command]
fn set_mobi_keys(app: AppHandle, cfg: MobiKeysCfg) {
    let vks: Vec<u16> = cfg.kb.iter().filter_map(|k| hotkeys::vk_from_name(k)).collect();
    let pads: Vec<gilrs::Button> = cfg.pad.iter().filter_map(|b| pad_button_from_name(b)).collect();
    if let Ok(mut s) = app.state::<MobiKeys>().0.lock() {
        *s = (vks, pads);
    }
}

#[tauri::command]
fn set_mobi_capture(active: bool) {
    let ms = if active { std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0) } else { 0 };
    MOBI_CAPTURE_AT.store(ms, Ordering::Relaxed);
}

#[derive(serde::Serialize)]
struct PadInfo {
    id: String,
    name: String,
}

#[derive(serde::Serialize)]
struct PadDiag {
    /// Le poller d'arrière-plan a-t-il réussi à démarrer gilrs ?
    init_ok: bool,
    /// Dernière erreur d'init du poller (None = aucune ou inconnue)
    init_err: Option<String>,
    /// Manettes visibles par le Compagnon (gilrs/WGI + XInput)
    gamepads: Vec<PadInfo>,
}

/// Diagnostic manette/joystick : liste les périphériques que le Compagnon voit vraiment.
/// Une instance temporaire suffit pour l'énumération ; le poller garde la sienne pour les événements.
#[tauri::command]
fn pad_diag() -> PadDiag {
    let init_err = PAD_INIT_ERR.lock().ok().and_then(|e| e.clone());
    match gilrs::Gilrs::new() {
        Ok(g) => PadDiag {
            init_ok: true,
            init_err,
            gamepads: g.gamepads().map(|(id, gp)| PadInfo { id: id.to_string(), name: gp.name().to_string() }).collect(),
        },
        Err(e) => PadDiag { init_ok: false, init_err: Some(e.to_string()), gamepads: Vec::new() },
    }
}

/// Fenêtre Star Citizen au premier plan ? (titre de fenêtre, sans lecture mémoire)
#[cfg(windows)]
pub(crate) fn is_star_citizen_foreground() -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowTextW};
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return false;
        }
        let mut buf = [0u16; 64];
        let n = GetWindowTextW(hwnd, buf.as_mut_ptr(), 64);
        let title = String::from_utf16_lossy(&buf[..n.max(0) as usize]);
        title.contains("Star Citizen")
    }
}

#[cfg(not(windows))]
pub(crate) fn is_star_citizen_foreground() -> bool {
    false
}

/// Masque le HUD (overlay + fenêtres de widgets) quand le mobiglas s'ouvre,
/// le réaffiche à sa fermeture — sauf si l'utilisateur l'avait caché lui-même.
fn mobi_apply(app: &AppHandle, open: bool) {
    let win = match overlay(app) {
        Ok(w) => w,
        Err(_) => return,
    };
    if open {
        let visible = win.is_visible().unwrap_or(false);
        MOBI_HID_HUD.store(visible, Ordering::Relaxed);
        if visible {
            let _ = win.hide();
            for (label, w) in app.webview_windows() {
                if label.starts_with("hudr-") {
                    let _ = w.hide();
                }
            }
        }
    } else if MOBI_HID_HUD.swap(false, Ordering::Relaxed) {
        let _ = win.show();
        let _ = win.set_always_on_top(true);
        let _ = win.set_ignore_cursor_events(CLICK_THROUGH.load(Ordering::Relaxed));
        let _ = app.emit_to("overlay", "hud2-cfg-changed", ());
    }
}

#[derive(Clone)]
struct KeyEntry {
    action: String,
    shortcut: Shortcut,
    combo: Option<hotkeys::Combo>,
}

#[derive(Default)]
struct Keys {
    /// toggle, lock, move, vault, route
    list: Vec<KeyEntry>,
}

static FIRED: std::sync::OnceLock<Mutex<std::collections::HashMap<String, std::time::Instant>>> =
    std::sync::OnceLock::new();

/// Instant du lancement de l'app : chronomètre le démarrage jusqu'à app_ready.
static BOOT_AT: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();

/// Un même appui peut être vu par le raccourci système ET par la lecture du clavier : on ne déclenche qu'une fois.
fn should_fire(action: &str) -> bool {
    let map = FIRED.get_or_init(|| Mutex::new(std::collections::HashMap::new()));
    let mut g = map.lock().unwrap_or_else(PoisonError::into_inner);
    let now = std::time::Instant::now();
    if let Some(t) = g.get(action) {
        if now.duration_since(*t) < std::time::Duration::from_millis(450) {
            return false;
        }
    }
    g.insert(action.to_string(), now);
    true
}

fn dispatch(app: &AppHandle, action: &str, via_poll: bool) {
    diag::record_hotkey(via_poll);
    if !should_fire(action) {
        return;
    }
    match action {
        "toggle" => {
            let _ = toggle_overlay_inner(app);
        }
        "edit" => {
            // Mode édition du HUD 2.0 : affiche l'overlay s'il est caché, puis ouvre l'éditeur.
            if let Ok(win) = overlay(app) {
                if !win.is_visible().unwrap_or(false) {
                    let _ = win.show();
                    let _ = win.set_always_on_top(true);
                    let _ = win.set_ignore_cursor_events(false);
                }
            }
            let _ = app.emit_to("overlay", "hud2-edit", ());
        }
        "lock" => {
            let _ = toggle_click_through_inner(app);
        }
        "move" => {
            let _ = toggle_move_inner(app);
        }
        "vault" => {
            let _ = hud_windows::emit_hud(&app, "hud-vault-start");
        }
        "route" => {
            let _ = hud_windows::emit_hud(&app, "hud-route-next");
        }
        _ => {}
    }
}

/// Lecture du clavier en arrière-plan (Windows) : complète les raccourcis système.
fn start_key_poller(app: AppHandle) {
    std::thread::spawn(move || {
        let mut down: std::collections::HashSet<String> = std::collections::HashSet::new();
        let mut mobi_kb: std::collections::HashSet<u16> = std::collections::HashSet::new();
        let mut mobi_pad: std::collections::HashSet<gilrs::Button> = std::collections::HashSet::new();
        // Manettes / joysticks (XInput et compatibles) : si aucun périphérique ou échec d'init,
        // la détection clavier continue de fonctionner normalement. Nouvel essai toutes les 5 s
        // tant que l'init a échoué (manette branchée après le lancement, backend absent au boot…).
        let mut gil = match gilrs::Gilrs::new() {
            Ok(g) => {
                if let Ok(mut e) = PAD_INIT_ERR.lock() { *e = None; }
                Some(g)
            }
            Err(e) => {
                if let Ok(mut s) = PAD_INIT_ERR.lock() { *s = Some(e.to_string()); }
                None
            }
        };
        let mut last_gil_try = std::time::Instant::now();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(25));

            if gil.is_none() && last_gil_try.elapsed() >= std::time::Duration::from_secs(5) {
                last_gil_try = std::time::Instant::now();
                match gilrs::Gilrs::new() {
                    Ok(g) => {
                        if let Ok(mut e) = PAD_INIT_ERR.lock() { *e = None; }
                        gil = Some(g);
                    }
                    Err(e) => {
                        if let Ok(mut s) = PAD_INIT_ERR.lock() { *s = Some(e.to_string()); }
                    }
                }
            }

            // Événements manette/joystick : appuis (bord montant) relayés aux réglages (capture)
            // et utilisés par le détecteur de mobiglas.
            let mut pad_pressed: std::collections::HashSet<gilrs::Button> = std::collections::HashSet::new();
            if let Some(g) = gil.as_mut() {
                while let Some(ev) = g.next_event() {
                    if let gilrs::EventType::ButtonPressed(b, _) = ev.event {
                        let name = pad_button_name(b);
                        let _ = app.emit_to("main", "mobi-pad", name);
                        if name != "Unknown" {
                            pad_pressed.insert(b);
                        }
                    }
                }
            }

            // Mobiglas : F1/F2/F11 (par défaut, modifiable) basculent, Échap ferme, boutons manette basculent.
            // Uniquement quand Star Citizen est au premier plan (sinon le F1/F2 du navigateur ou d'une
            // autre appli déclencherait le HUD) et hors capture (réglages).
            if !mobi_capture_active() && is_star_citizen_foreground() {
                let (vks, pads) = match app.state::<MobiKeys>().0.lock() {
                    Ok(s) => s.clone(),
                    Err(_) => (Vec::new(), Vec::new()),
                };
                for vk in vks {
                    let pressed = hotkeys::vk_down(vk);
                    if pressed && mobi_kb.insert(vk) {
                        let open = if vk == 0x1B { false } else { !MOBI_OPEN.load(Ordering::Relaxed) };
                        MOBI_OPEN.store(open, Ordering::Relaxed);
                        mobi_apply(&app, open);
                    } else if !pressed {
                        mobi_kb.remove(&vk);
                    }
                }
                for b in pads {
                    if pad_pressed.contains(&b) && mobi_pad.insert(b) {
                        let open = !MOBI_OPEN.load(Ordering::Relaxed);
                        MOBI_OPEN.store(open, Ordering::Relaxed);
                        mobi_apply(&app, open);
                    } else if !pad_pressed.contains(&b) {
                        mobi_pad.remove(&b);
                    }
                }
            } else if mobi_capture_active() {
                // Pendant la capture dans les réglages : on n'interprète pas les touches
                mobi_kb.clear();
                mobi_pad.clear();
            }

            let entries: Vec<(String, hotkeys::Combo)> = {
                let state = app.state::<AppKeys>();
                let keys = match state.0.lock() {
                    Ok(k) => k,
                    Err(_) => continue,
                };
                keys.list.iter().filter_map(|e| e.combo.map(|c| (e.action.clone(), c))).collect()
            };
            for (action, combo) in entries {
                if hotkeys::combo_pressed(&combo) {
                    if down.insert(action.clone()) {
                        dispatch(&app, &action, true);
                    }
                } else {
                    down.remove(&action);
                }
            }
        }
    });
}

#[derive(serde::Deserialize)]
struct ShortcutDef {
    action: String,
    combo: String,
}

const ACTIONS: [(&str, &str); 6] = [
    ("toggle", "Afficher / masquer le HUD"),
    ("edit", "Mode édition du HUD"),
    ("lock", "Clics traversants"),
    ("move", "Déplacer le HUD"),
    ("vault", "Lancer le timer du Vault"),
    ("route", "Étape suivante de la route"),
];
struct AppKeys(Mutex<Keys>);

fn overlay(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    overlay_window(app).ok_or_else(|| "Fenêtre HUD introuvable".to_string())
}

/// Fenêtre overlay partagée (aussi utilisée par telemetry.rs).
pub fn overlay_window(app: &AppHandle) -> Option<tauri::WebviewWindow> {
    app.get_webview_window("overlay")
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

fn finish_splash(app: &AppHandle) {
    if let Some(s) = app.get_webview_window("splash") {
        let _ = s.close();
    }
    show_main(app);
}

fn toggle_overlay_inner(app: &AppHandle) -> Result<bool, String> {
    let win = overlay(app)?;
    if win.is_visible().map_err(|e| e.to_string())? {
        win.hide().map_err(|e| e.to_string())?;
        // Mode régions (HUD 2.0) : les widgets vivent dans des fenêtres hudr-* séparées.
        // Il faut les cacher aussi, sinon le HUD « ne se cache plus ».
        for (label, w) in app.webview_windows() {
            if label.starts_with("hudr-") {
                let _ = w.hide();
            }
        }
        Ok(false)
    } else {
        win.show().map_err(|e| e.to_string())?;
        win.set_always_on_top(true).map_err(|e| e.to_string())?;
        win.set_ignore_cursor_events(CLICK_THROUGH.load(Ordering::Relaxed))
            .map_err(|e| e.to_string())?;
        // Réaffiche les fenêtres de widgets : l'overlay recalcule et resynchronise ses régions.
        let _ = app.emit_to("overlay", "hud2-cfg-changed", ());
        Ok(true)
    }
}

fn toggle_click_through_inner(app: &AppHandle) -> Result<bool, String> {
    let next = !CLICK_THROUGH.load(Ordering::Relaxed);
    CLICK_THROUGH.store(next, Ordering::Relaxed);
    if let Some(win) = app.get_webview_window("overlay") {
        win.set_ignore_cursor_events(next)
            .map_err(|e| e.to_string())?;
    }
    // Le HUD 2.0 affiche son « mode souris » temporaire quand les clics ne traversent plus,
    // et les fenêtres de widgets se cachent : l'état réel est transmis en charge utile.
    let _ = app.emit_to("overlay", "hud-clickthrough", next);
    for (label, _) in app.webview_windows() {
        if label.starts_with("hudr-") {
            let _ = app.emit_to(label.as_str(), "hud-clickthrough", next);
        }
    }
    Ok(next)
}

/// Active/désactive le mode « déplacer » : le HUD devient cliquable avec une barre de glissement.
fn toggle_move_inner(app: &AppHandle) -> Result<(), String> {
    let win = overlay(app)?;
    if !win.is_visible().map_err(|e| e.to_string())? {
        toggle_overlay_inner(app)?;
    }
    hud_windows::emit_hud(app, "hud-move-toggle");
    Ok(())
}

fn apply_shortcuts(app: &AppHandle, defs: &[ShortcutDef]) -> Result<(), String> {
    let mut parsed: Vec<(String, &'static str, Shortcut)> = Vec::new();
    for d in defs {
        let Some((_, label)) = ACTIONS.iter().find(|(a, _)| *a == d.action) else {
            return Err(format!("Action inconnue : {}", d.action));
        };
        let sc = d
            .combo
            .trim()
            .parse::<Shortcut>()
            .map_err(|e| format!("Raccourci « {label} » invalide ({}) : {e}", d.combo))?;
        if parsed.iter().any(|(_, _, other)| other.id() == sc.id()) {
            return Err("Deux actions ne peuvent pas avoir le même raccourci.".to_string());
        }
        parsed.push((d.action.clone(), *label, sc));
    }

    let gs = app.global_shortcut();
    gs.unregister_all().map_err(|e| e.to_string())?;
    let mut failed: Vec<String> = Vec::new();
    let mut registered: Vec<KeyEntry> = Vec::new();
    for (action, label, sc) in parsed {
        if let Err(e) = gs.register(sc.clone()) {
            // Non bloquant : la lecture directe du clavier prend le relais (voir start_key_poller).
            failed.push(format!("{label} ({e})"));
        }
        let combo = defs.iter().find(|d| d.action == action).and_then(|d| hotkeys::parse_combo(&d.combo));
        registered.push(KeyEntry { action, shortcut: sc, combo });
    }
    {
        let state = app.state::<AppKeys>();
        let mut k = state.0.lock().map_err(|e| e.to_string())?;
        k.list = registered;
    }
    if failed.is_empty() {
        Ok(())
    } else {
        Err(format!(
            "Raccourci déjà utilisé par une autre application : {}",
            failed.join(" ; ")
        ))
    }
}

fn default_shortcuts() -> Vec<ShortcutDef> {
    [
        ("toggle", "Alt+Shift+A"),
        ("edit", "Alt+Shift+E"),
        ("lock", "Alt+Shift+L"),
        ("move", "Alt+Shift+M"),
        ("vault", "Alt+Shift+V"),
        ("route", "Alt+Shift+N"),
    ]
    .iter()
    .map(|(a, c)| ShortcutDef { action: a.to_string(), combo: c.to_string() })
    .collect()
}

/* ------------------------------ commandes ------------------------------ */

#[tauri::command]
fn app_ready(app: AppHandle) {
    if let Some(t) = BOOT_AT.get() {
        println!("[boot] interface prête en {:?}", t.elapsed());
    }
    finish_splash(&app);
}

#[tauri::command]
fn hide_main(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// true si l'app tourne packagée MSIX (Microsoft Store) : dans ce cas les mises à jour
/// sont gérées par le Store, le vérificateur intégré doit se taire.
#[tauri::command]
fn is_store_package() -> bool {
    std::env::var_os("PACKAGE_FAMILY_NAME").is_some()
        || std::env::var_os("PACKAGE_NAME").is_some()
}

#[tauri::command]
fn toggle_overlay(app: AppHandle) -> Result<bool, String> {
    toggle_overlay_inner(&app)
}

/// Active/désactive l'activation (focus) de l'overlay : activable seulement en mode édition
/// (champs de saisie du HUD 2.0), sinon il ne doit pas voler Alt+Espace / le focus du jeu.
#[tauri::command]
fn set_overlay_focusable(app: AppHandle, enabled: bool) -> Result<(), String> {
    let win = overlay(&app)?;
    win.set_focusable(enabled).map_err(|e| e.to_string())
}

#[tauri::command]
fn toggle_overlay_click_through(app: AppHandle) -> Result<bool, String> {
    toggle_click_through_inner(&app)
}

#[tauri::command]
fn toggle_overlay_move(app: AppHandle) -> Result<(), String> {
    toggle_move_inner(&app)
}

#[tauri::command]
fn set_overlay_click_through(app: AppHandle, enabled: bool) -> Result<(), String> {
    CLICK_THROUGH.store(enabled, Ordering::Relaxed);
    if let Some(win) = app.get_webview_window("overlay") {
        win.set_ignore_cursor_events(enabled)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn set_overlay_geometry(
    app: AppHandle,
    x: Option<i32>,
    y: Option<i32>,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let win = overlay(&app)?;
    win.set_size(tauri::LogicalSize::new(width, height))
        .map_err(|e| e.to_string())?;
    if let (Some(x), Some(y)) = (x, y) {
        win.set_position(tauri::PhysicalPosition::new(x, y))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Place le HUD dans un coin de l'écran : tl, tr, bl, br. Renvoie la position (pixels physiques).
/// (Commande retirée avec le HUD classique 1.x — le HUD 2.0 utilise ses propres régions.)
#[tauri::command]
fn place_overlay(app: AppHandle, corner: String) -> Result<(i32, i32), String> {
    let win = overlay(&app)?;
    let mon = match win.current_monitor().map_err(|e| e.to_string())? {
        Some(m) => m,
        None => app
            .primary_monitor()
            .map_err(|e| e.to_string())?
            .ok_or("Aucun écran détecté")?,
    };
    let msize = mon.size();
    let mpos = mon.position();
    let wsize = win.outer_size().map_err(|e| e.to_string())?;
    let margin = 24i32;
    let x = if corner.contains('r') {
        mpos.x + msize.width as i32 - wsize.width as i32 - margin
    } else {
        mpos.x + margin
    };
    let y = if corner.contains('b') {
        mpos.y + msize.height as i32 - wsize.height as i32 - margin
    } else {
        mpos.y + margin
    };
    win.set_position(tauri::PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;
    Ok((x, y))
}

#[tauri::command]
fn set_shortcuts(app: AppHandle, shortcuts: Vec<ShortcutDef>) -> Result<(), String> {
    apply_shortcuts(&app, &shortcuts)
}

#[tauri::command]
fn save_wp_token(username: String, app_password: String) -> Result<(), String> {
    let entry = Entry::new(SERVICE_NAME, &username).map_err(|e| e.to_string())?;
    entry.set_password(&app_password).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_wp_token(username: String) -> Result<String, String> {
    let entry = Entry::new(SERVICE_NAME, &username).map_err(|e| e.to_string())?;
    entry.get_password().map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_wp_token(username: String) -> Result<(), String> {
    let entry = Entry::new(SERVICE_NAME, &username).map_err(|e| e.to_string())?;
    entry.delete_credential().map_err(|e| e.to_string())
}

pub fn run() {
    let _ = BOOT_AT.set(std::time::Instant::now());
    // En cas de plantage, le message est écrit dans %TEMP%\aterre-compagnon-crash.log
    std::panic::set_hook(Box::new(|info| {
        let _ = std::fs::write(
            std::env::temp_dir().join("aterre-compagnon-crash.log"),
            format!("{info}"),
        );
    }));

    tauri::Builder::default()
        .manage(AppKeys(Mutex::new(Keys::default())))
        .manage(MobiKeys(Mutex::new((vec![0x70, 0x71, 0x7A, 0x1B], Vec::new())))) // F1, F2, F11, Échap
        .manage(telemetry::TelemetryState::default())
        // Un seul compagnon : un second lancement réaffiche et active la fenêtre existante.
        // Ce plugin DOIT être enregistré en premier (il vérifie le verrou avant tout le reste).
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_main(app);
        }))
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let action = {
                        let state = app.state::<AppKeys>();
                        let keys = match state.0.lock() {
                            Ok(k) => k,
                            Err(_) => return,
                        };
                        let id = shortcut.id();
                        let found = keys.list.iter().find(|e| e.shortcut.id() == id).map(|e| e.action.clone());
                        found
                    };
                    if let Some(a) = action {
                        dispatch(app, &a, false);
                    }
                })
                .build(),
        )
        .on_window_event(|window, event| {
            // Si la fenêtre principale est détruite, on quitte vraiment (le HUD ne garde pas l'app en vie).
            if let tauri::WindowEvent::Destroyed = event {
                if window.label() == "main" {
                    window.app_handle().exit(0);
                }
            }
        })
        .setup(|app| {
            let handle = app.handle().clone();

            // Raccourcis par défaut (l'interface applique ensuite ceux choisis par l'utilisateur)
            if let Err(e) = apply_shortcuts(&handle, &default_shortcuts()) {
                eprintln!("{e}");
            }

            // Icône dans la zone de notification (system tray)
            let open =
                MenuItem::with_id(app, "open", "Ouvrir ATERRE Compagnon", true, None::<&str>)?;
            let hud =
                MenuItem::with_id(app, "hud", "Afficher / masquer le HUD", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quitter", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &hud, &quit])?;
            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("ATERRE Compagnon")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "open" => show_main(app),
                    "hud" => {
                        let _ = toggle_overlay_inner(app);
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;

            start_key_poller(handle.clone());

            // L'overlay ne doit JAMAIS être activable hors édition : sinon il vole le focus
            // (Alt+Espace, Alt+Tab, clics) au compagnon et au jeu.
            if let Some(w) = app.get_webview_window("overlay") {
                let _ = w.set_focusable(false);
            }

            // Un seul flux de télémétrie pour toutes les fenêtres (sinon le thread UI sature).
            crate::telemetry::start_telemetry_broadcast(handle.clone());
            crate::stream_server::start_stream_server(handle.clone());
            crate::mobile_server::start_mobile_server(handle.clone());

            // Star Citizen peut se replacer au-dessus du HUD : on réaffirme « toujours au premier plan » toutes les 2 s.
            let keeper = app.handle().clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_secs(2));
                if let Some(w) = keeper.get_webview_window("overlay") {
                    if w.is_visible().unwrap_or(false) {
                        let _ = w.set_always_on_top(true);
                    }
                }
            });

            // Filet de sécurité : si l'interface ne répond pas, on ferme le splash au bout de 15 s
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_secs(15));
                if handle.get_webview_window("splash").is_some() {
                    finish_splash(&handle);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_ready,
            hide_main,
            quit_app,
            toggle_overlay,
            is_store_package,
            set_overlay_focusable,
            toggle_overlay_click_through,
            toggle_overlay_move,
            set_overlay_click_through,
            set_overlay_geometry,
            place_overlay,
            set_shortcuts,
            set_mobi_keys,
            set_mobi_capture,
            pad_diag,
            diag::hotkey_diag,
            diag::relaunch_as_admin,
            binds::binds_find_dirs,
            binds::binds_read,
            keys::keys_send,
            mobile_server::hub_status,
            mobile_server::hub_set_enabled,
            mobile_server::hub_layout_push,
            logbook::sc_logs_info,
            logbook::sc_log_tail,
            mobile_server::hub_data_push,
            mobile_binds::hub_set_actions,
            screenshots::latest_screenshot,
            save_wp_token,
            get_wp_token,
            delete_wp_token,
            telemetry::telemetry_connect,
            telemetry::telemetry_disconnect,
            telemetry::telemetry_forget,
            telemetry::telemetry_has_saved,
            telemetry::telemetry_snapshot,
            telemetry::telemetry_catalog,
            telemetry::list_monitors,
            telemetry::set_overlay_bounds,
            telemetry::set_overlay_region,
            telemetry::show_overlay_cmd,
            hud_windows::hud_sync_regions,
            hud_windows::hud_stop_regions,
            hud_windows::hud_resize_region,
            hud_windows::hud_regions_get,
            telemetry::game_running_cmd,
            telemetry::telemetry_actions,
            telemetry::telemetry_trigger,
            telemetry::telemetry_probe,
            telemetry::open_game_folder,
            gametools::game_installs,
            gametools::game_validate,
            gametools::loc_status,
            gametools::loc_check,
            gametools::loc_install,
            gametools::loc_uninstall,
            gametools::cache_scan,
            gametools::cache_clear
        ])
        .run(tauri::generate_context!())
        .expect("Erreur au démarrage d'ATERRE Compagnon");
}
