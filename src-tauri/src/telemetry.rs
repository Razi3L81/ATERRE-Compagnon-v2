//! Commandes Tauri de la télémétrie du jeu (voir `telemetry_core.rs`).
//! La passphrase n'est jamais renvoyée à l'interface : elle reste dans le Gestionnaire d'identification Windows.

use keyring::Entry;

use sc_telemetry_client::Passphrase;
use tauri::{Manager, State};

use crate::telemetry_core::{kind_str, ActionInfo, Snapshot, TelemetryCore};

const SERVICE: &str = "fr.aterre.compagnon";
const USER: &str = "game-telemetry-passphrase";

#[derive(Default)]
pub struct TelemetryState(pub TelemetryCore);

fn saved_passphrase() -> Option<String> {
    Entry::new(SERVICE, USER).ok()?.get_password().ok()
}

#[tauri::command]
pub async fn telemetry_connect(
    state: State<'_, TelemetryState>,
    passphrase: Option<String>,
    remember: bool,
    port: Option<u16>,
) -> Result<(), String> {
    // On ne se connecte qu'à ce PC (127.0.0.1) : la passphrase ne part jamais vers une autre machine.
    let port = port.unwrap_or(2942);
    if port < 1024 {
        return Err("Port invalide (entre 1024 et 65535).".to_string());
    }
    let given: Option<String> = passphrase
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    let pasted = match given.clone() {
        Some(p) => p,
        None => saved_passphrase().ok_or("Aucune passphrase enregistrée : colle celle du jeu.")?,
    };
    let pass = match Passphrase::parse(&pasted) {
        Ok(Some(p)) => p,
        Ok(None) => return Err("Entre la passphrase du jeu.".to_string()),
        Err(e) => return Err(format!("Passphrase invalide : {e}")),
    };
    if remember && given.is_some() {
        Entry::new(SERVICE, USER)
            .and_then(|e| e.set_password(&pasted))
            .map_err(|e| e.to_string())?;
    }
    state
        .0
        .connect(&format!("127.0.0.1:{port}"), pass, given.is_some());
    Ok(())
}

#[tauri::command]
pub fn telemetry_disconnect(state: State<'_, TelemetryState>) {
    state.0.disconnect();
}

/// Déconnecte et supprime la passphrase enregistrée.
#[tauri::command]
pub fn telemetry_forget(state: State<'_, TelemetryState>) -> Result<(), String> {
    state.0.disconnect();
    if let Ok(entry) = Entry::new(SERVICE, USER) {
        let _ = entry.delete_credential();
    }
    Ok(())
}

#[tauri::command]
pub fn telemetry_has_saved() -> bool {
    saved_passphrase().is_some()
}

#[tauri::command]
pub fn telemetry_snapshot(state: State<'_, TelemetryState>) -> Snapshot {
    state.0.snapshot()
}

/// Diffuse la trame courante à toutes les fenêtres toutes les 250 ms : UNE seule
/// construction + sérialisation par cycle. Les sondages `invoke` de chaque fenêtre
/// reconstruisaient et resérialisaient tout l'instantané 4×/s et par fenêtre —
/// cela saturait le thread UI (lag du compagnon, fenêtre qui se bloque au déplacement).
pub fn start_telemetry_broadcast(app: tauri::AppHandle) {
    use tauri::Emitter;
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_millis(250));
        let snap = app.state::<TelemetryState>().0.snapshot();
        let _ = app.emit("aterre-tel", snap);
    });
}

#[derive(serde::Serialize)]
pub struct FieldMetaOut {
    pub id: &'static str,
    pub label: &'static str,
    pub long_label: Option<&'static str>,
    pub kind: &'static str,
    pub unit: Option<&'static str>,
}

/// Catalogue complet des champs du SDK officiel : alimente les menus de choix de l'éditeur du HUD 2.0.
#[tauri::command]
pub fn telemetry_catalog() -> Vec<FieldMetaOut> {
    sc_field_catalog::FIELDS
        .iter()
        .map(|d| FieldMetaOut {
            id: d.id,
            label: d.label,
            long_label: d.long_label,
            kind: kind_str(d.kind),
            unit: d.unit,
        })
        .collect()
}

#[tauri::command]
pub fn telemetry_actions(state: State<'_, TelemetryState>) -> Vec<ActionInfo> {
    state.0.actions()
}

/// Déclenche une action depuis un thread standard (hub mobile) : bloque jusqu'à la réponse du jeu.
/// Le jeu renvoie un statut (ok, carte inactive, bloquée par un menu…) : seul « ok » est un succès,
/// les autres statuts remontent comme erreur pour être journalisés et affichés sur le mobile.
pub fn trigger_blocking(app: &tauri::AppHandle, action: &str) -> Result<(), String> {
    use tauri::Manager;
    let state = app.state::<TelemetryState>();
    let status = tauri::async_runtime::block_on(state.0.trigger(action, None))?;
    if status == "ok" {
        Ok(())
    } else {
        Err(format!("jeu : {status}"))
    }
}

/// Déclenche une action de jeu. Appelée uniquement depuis un geste explicite du joueur (clic).
#[tauri::command]
pub async fn telemetry_trigger(
    state: State<'_, TelemetryState>,
    action: String,
    hold_ms: Option<u32>,
) -> Result<String, String> {
    state
        .0
        .trigger(&action, hold_ms)
        .await
        .map(|s| s.to_string())
}

#[derive(serde::Serialize)]
pub struct Probe {
    pub reachable: bool,
    pub addr: String,
    pub detail: String,
}

/// Vérifie seulement si quelque chose écoute sur le port du service de télémétrie (aucune donnée échangée).
#[tauri::command]
pub fn telemetry_probe(port: Option<u16>) -> Probe {
    use std::net::{SocketAddr, TcpStream};
    use std::time::Duration;
    let port = port.unwrap_or(2942);
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    match TcpStream::connect_timeout(&addr, Duration::from_millis(800)) {
        Ok(_) => Probe {
            reachable: true,
            addr: addr.to_string(),
            detail: String::new(),
        },
        Err(e) => Probe {
            reachable: false,
            addr: addr.to_string(),
            detail: e.to_string(),
        },
    }
}

/* ---------------- Écran et géométrie (HUD 2.0 plein écran) ---------------- */

#[derive(serde::Serialize)]
pub struct MonitorInfo {
    pub index: usize,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub scale: f64,
    pub primary: bool,
}

/// Liste les écrans (l'éditeur du HUD 2.0 les propose, les widgets se placent en pourcentage).
#[tauri::command]
pub fn list_monitors(app: tauri::AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let primary = app.primary_monitor().map_err(|e| e.to_string())?;
    let list = app.available_monitors().map_err(|e| e.to_string())?;
    Ok(list
        .iter()
        .enumerate()
        .map(|(i, m)| MonitorInfo {
            index: i,
            name: m.name().map_or_else(|| format!("Écran {}", i + 1), |s| s.to_owned()),
            x: m.position().x,
            y: m.position().y,
            width: m.size().width,
            height: m.size().height,
            scale: m.scale_factor(),
            primary: primary
                .as_ref()
                .is_some_and(|p| p.position() == m.position() && p.size() == m.size()),
        })
        .collect())
}

/// Place le HUD sur un écran entier (pixels physiques) : chaque widget se positionne ensuite en pourcentage.
#[tauri::command]
pub fn set_overlay_bounds(
    app: tauri::AppHandle,
    monitor: Option<usize>,
) -> Result<(), String> {
    let win = crate::overlay_window(&app).ok_or("Fenêtre HUD introuvable")?;
    let list = app.available_monitors().map_err(|e| e.to_string())?;
    let primary = app
        .primary_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("Aucun écran détecté")?;
    let m = match monitor {
        Some(i) => list.get(i).ok_or("Écran introuvable")?,
        None => &primary,
    };
    let pos = m.position();
    let size = m.size();
    win.set_position(tauri::PhysicalPosition::new(pos.x, pos.y))
        .map_err(|e| e.to_string())?;
    win.set_size(tauri::PhysicalSize::new(size.width, size.height))
        .map_err(|e| e.to_string())
}

/// Vrai quand Star Citizen tourne (le HUD 2.0 peut se cacher sinon).
#[tauri::command]
pub fn game_running_cmd() -> bool {
    crate::gametools_core::game_running()
}

/// Affiche le HUD sans basculer (utilisé par l'éditeur du HUD 2.0).
#[tauri::command]
pub fn show_overlay_cmd(app: tauri::AppHandle) -> Result<(), String> {
    let win = crate::overlay_window(&app).ok_or("Fenêtre HUD introuvable")?;
    win.show().map_err(|e| e.to_string())?;
    win.set_always_on_top(true).map_err(|e| e.to_string())
}

/// Réduit la fenêtre HUD à une zone précise (pixels écran) : en jeu, seuls les widgets
/// interceptent les clics, l'espace vide laisse tout passer vers Star Citizen.
#[tauri::command]
pub fn set_overlay_region(
    app: tauri::AppHandle,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) -> Result<(), String> {
    let win = crate::overlay_window(&app).ok_or("Fenêtre HUD introuvable")?;
    win.set_position(tauri::PhysicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;
    win.set_size(tauri::PhysicalSize::new(width, height))
        .map_err(|e| e.to_string())
}

/// Ouvre dans l'Explorateur le dossier d'installation du jeu (là où se trouvent `user.cfg` et `Game.log`).
/// Le Compagnon ne lit ni ne modifie aucun fichier du jeu.
#[tauri::command]
pub fn open_game_folder() -> Result<String, String> {
    let bases = [
        "Program Files\\Roberts Space Industries\\StarCitizen",
        "Roberts Space Industries\\StarCitizen",
        "Games\\Roberts Space Industries\\StarCitizen",
        "StarCitizen",
    ];
    for channel in ["LIVE", "PTU", "EPTU", "TECH-PREVIEW"] {
        for drive in b'C'..=b'Z' {
            for base in bases {
                let path = format!("{}:\\{}\\{}", drive as char, base, channel);
                if std::path::Path::new(&path).is_dir() {
                    std::process::Command::new("explorer")
                        .arg(&path)
                        .spawn()
                        .map_err(|e| e.to_string())?;
                    return Ok(path);
                }
            }
        }
    }
    Err("Dossier du jeu introuvable aux emplacements habituels. Dans le lanceur RSI : Paramètres → Bibliothèque (ou Installation) → « Ouvrir le dossier ».".to_string())
}
