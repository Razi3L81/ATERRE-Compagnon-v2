//! Fenêtres du HUD 2.0 en mode « clics sur les widgets » : une petite fenêtre par groupe
//! de widgets voisins. WebView2 ne sait pas laisser passer les clics par pixel (limitation
//! Microsoft), donc on découpe : entre les fenêtres, Star Citizen reçoit tout.

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

/// Dernier découpage connu : les fenêtres de widgets le relisent au démarrage
/// (l'événement peut partir avant que le JS d'une fenêtre neuve n'écoute).
static LAST_REGIONS: Mutex<Option<HudRegionsPayload>> = Mutex::new(None);

/// set_skip_taskbar de l'overlay déjà appliqué sur le thread UI (une seule fois).
static OVERLAY_TASKBAR_DONE: AtomicBool = AtomicBool::new(false);

#[derive(Deserialize, Serialize, Clone)]
pub struct HudRegion {
    pub index: usize,
    /// Position et taille en pixels physiques, relative à l'origine de l'écran choisi.
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    /// Identifiants des widgets du groupe : chaque fenêtre rend EXACTEMENT ce groupe
    /// (sinon chaque fenêtre recalculait un clustering différent avec sa propre
    /// télémétrie et le contenu débordait de la fenêtre).
    #[serde(default)]
    pub ids: Vec<String>,
}

#[derive(Deserialize, Serialize, Clone)]
pub struct HudRegionsPayload {
    /// Origine de l'écran du HUD (pixels physiques).
    pub monitor_x: i32,
    pub monitor_y: i32,
    pub regions: Vec<HudRegion>,
}

fn region_label(i: usize) -> String {
    format!("hudr-{i}")
}

/// Crée / place / montre les fenêtres de widgets, ferme les autres, et réduis la fenêtre
/// principale du HUD à un timbre-poste 1×1 (elle continue de piloter sans gêner ni capter les clics).
#[tauri::command]
pub async fn hud_sync_regions(app: AppHandle, payload: HudRegionsPayload) -> Result<(), String> {
    let wanted: Vec<String> = payload.regions.iter().map(|r| region_label(r.index)).collect();

    // Mémorise le découpage pour les fenêtres créées juste après (elles relisent
    // hud_regions_get au démarrage, l'événement étant parti trop tôt pour elles).
    if let Ok(mut st) = LAST_REGIONS.lock() {
        *st = Some(payload.clone());
    }

    // Ferme les fenêtres de widgets qui ne servent plus.
    let existing: Vec<String> = app.webview_windows().keys().cloned().collect();
    for label in existing {
        if label.starts_with("hudr-") && !wanted.contains(&label) {
            if let Some(w) = app.get_webview_window(&label) {
                let _ = w.close();
            }
        }
    }

    for r in &payload.regions {
        let label = region_label(r.index);
        let px = payload.monitor_x + r.x;
        let py = payload.monitor_y + r.y;
        if let Some(w) = app.get_webview_window(&label) {
            let _ = w.set_position(tauri::PhysicalPosition::new(px, py));
            let _ = w.set_size(tauri::PhysicalSize::new(r.width, r.height));
            let _ = w.show();
            let _ = w.set_always_on_top(true);
        } else {
            let app2 = app.clone();
            let label2 = label.clone();
            // Créée cachée, positionnée, puis montrée : évite le flash en (0,0).
            let win = WebviewWindowBuilder::new(&app2, &label2, WebviewUrl::App("index.html".into()))
                .title("ATERRE HUD")
                .transparent(true)
                .decorations(false)
                .resizable(false)
                .skip_taskbar(true)
                .always_on_top(true)
                .shadow(false)
                .focused(false)
                .focusable(false)
                .visible(false)
                .build()
                .map_err(|e| e.to_string())?;
            let _ = win.set_position(tauri::PhysicalPosition::new(px, py));
            let _ = win.set_size(tauri::PhysicalSize::new(r.width.max(1), r.height.max(1)));
            // set_skip_taskbar passe par un appel COM vers Explorer (ITaskbarList::DeleteTab) :
            // il DOIT tourner sur le thread UI (qui pompe les messages), sinon l'appel STA
            // se bloque et toute l'application gèle (fenêtres fantômes « Ne répond pas »).
            // Le .skip_taskbar(true) du builder ne suffit pas toujours sous Windows.
            let w2 = win.clone();
            let _ = app2.run_on_main_thread(move || {
                let _ = w2.set_skip_taskbar(true);
            });
            let _ = win.show();
        }
    }

    // Diffuse le découpage aux fenêtres de widgets déjà vivantes (changement de disposition…).
    for (label, _) in app.webview_windows().iter() {
        if label.starts_with("hudr-") {
            let _ = app.emit_to(label.as_str(), "hud-regions", payload.clone());
        }
    }

    // La fenêtre principale du HUD passe en 1×1 dans le coin de l'écran : invisible mais active.
    if let Some(main) = app.get_webview_window("overlay") {
        let _ = main.set_position(tauri::PhysicalPosition::new(payload.monitor_x, payload.monitor_y));
        let _ = main.set_size(tauri::PhysicalSize::new(1u32, 1u32));
        let _ = main.set_ignore_cursor_events(true);
        // Une seule fois par session, et sur le thread UI (appel COM, voir ci-dessus).
        if !OVERLAY_TASKBAR_DONE.swap(true, Ordering::Relaxed) {
            let app3 = app.clone();
            let _ = app.run_on_main_thread(move || {
                if let Some(m) = app3.get_webview_window("overlay") {
                    let _ = m.set_skip_taskbar(true);
                }
            });
        }
    }
    Ok(())
}

/// Referme toutes les fenêtres de widgets et rend la fenêtre principale au HUD plein écran.
#[tauri::command]
pub async fn hud_stop_regions(app: AppHandle) -> Result<(), String> {
    let existing: Vec<String> = app.webview_windows().keys().cloned().collect();
    for label in existing {
        if label.starts_with("hudr-") {
            if let Some(w) = app.get_webview_window(&label) {
                let _ = w.close();
            }
        }
    }
    if let Some(main) = app.get_webview_window("overlay") {
        // Ne PAS rétablir « clicables » si le mode traversant est actif : sinon l'overlay plein
        // écran capture tous les clics et le joueur ne peut plus cliquer DANS LE JEU.
        let _ = main.set_ignore_cursor_events(crate::CLICK_THROUGH.load(std::sync::atomic::Ordering::Relaxed));
    }
    if let Ok(mut st) = LAST_REGIONS.lock() {
        *st = None;
    }
    Ok(())
}

/// Le découpage courant, relu par les fenêtres de widgets au démarrage.
#[tauri::command]
pub async fn hud_regions_get() -> Option<HudRegionsPayload> {
    LAST_REGIONS.lock().ok().and_then(|g| g.clone())
}

/// Ajuste la taille d'une fenêtre de widgets (après mesure réelle du contenu).
#[tauri::command]
pub fn hud_resize_region(app: AppHandle, label: String, width: u32, height: u32) -> Result<(), String> {
    if !label.starts_with("hudr-") {
        return Err("Étiquette inattendue".to_string());
    }
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.set_size(tauri::PhysicalSize::new(width.max(1), height.max(1)));
    }
    Ok(())
}

/// Relie un événement du HUD à la fenêtre principale ET à toutes les fenêtres de widgets.
pub fn emit_hud(app: &AppHandle, event: &str) {
    let _ = app.emit_to("overlay", event, ());
    let windows = app.webview_windows();
    for (label, _) in windows.iter() {
        if label.starts_with("hudr-") {
            let _ = app.emit_to(label.as_str(), event, ());
        }
    }
}
