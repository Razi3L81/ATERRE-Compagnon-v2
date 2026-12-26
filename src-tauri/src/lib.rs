mod diag;
mod hud_windows;
mod hotkeys;
mod gametools;
mod gametools_core;
mod telemetry;
mod telemetry_core;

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
        loop {
            std::thread::sleep(std::time::Duration::from_millis(25));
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
    // En cas de plantage, le message est écrit dans %TEMP%\aterre-compagnon-crash.log
    std::panic::set_hook(Box::new(|info| {
        let _ = std::fs::write(
            std::env::temp_dir().join("aterre-compagnon-crash.log"),
            format!("{info}"),
        );
    }));

    tauri::Builder::default()
        .manage(AppKeys(Mutex::new(Keys::default())))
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
            diag::hotkey_diag,
            diag::relaunch_as_admin,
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
