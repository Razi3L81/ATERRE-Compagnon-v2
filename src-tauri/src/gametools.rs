//! Commandes Tauri des outils du jeu : traduction (global.ini + user.cfg) et cache.
//! La logique est dans `gametools_core.rs` (testée séparément). Ici : mémoire des installations et commandes.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

use crate::gametools_core as core;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct InstallRecord {
    pub source_id: String,
    pub source_label: String,
    pub language: String,
    pub url: String,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
    pub size: u64,
    pub installed_at: u64,
    /// Valeurs de user.cfg avant la première installation (pour tout remettre à l'identique).
    pub prev_language: Option<String>,
    pub prev_audio: Option<String>,
    pub audio_set: bool,
}

fn store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("translations.json"))
}

fn load(app: &AppHandle) -> HashMap<String, InstallRecord> {
    store_path(app)
        .ok()
        .and_then(|p| std::fs::read(p).ok())
        .and_then(|b| serde_json::from_slice(&b).ok())
        .unwrap_or_default()
}

fn save(app: &AppHandle, map: &HashMap<String, InstallRecord>) -> Result<(), String> {
    let json = serde_json::to_vec_pretty(map).map_err(|e| e.to_string())?;
    std::fs::write(store_path(app)?, json).map_err(|e| e.to_string())
}

fn key(game: &Path) -> String {
    game.to_string_lossy().to_lowercase()
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn game_installs() -> Result<Vec<core::Install>, String> {
    blocking(core::find_installs).await
}

#[tauri::command]
pub fn game_validate(path: String) -> Result<String, String> {
    core::validate_game_dir(&path).map(|p| p.to_string_lossy().to_string())
}

#[derive(Serialize)]
pub struct LocStatus {
    pub language: Option<String>,
    pub audio: Option<String>,
    pub record: Option<InstallRecord>,
    pub running: bool,
}

#[tauri::command]
pub async fn loc_status(app: AppHandle, game_dir: String) -> Result<LocStatus, String> {
    let game = core::validate_game_dir(&game_dir)?;
    let record = load(&app).get(&key(&game)).cloned();
    blocking(move || LocStatus {
        language: core::read_cfg_value(&game, "g_language"),
        audio: core::read_cfg_value(&game, "g_languageAudio"),
        record,
        running: core::game_running(),
    })
    .await
}

#[tauri::command]
pub async fn loc_check(url: String) -> Result<core::RemoteMeta, String> {
    core::head(&url).await
}

#[tauri::command]
pub async fn loc_install(
    app: AppHandle,
    game_dir: String,
    language: String,
    source_id: String,
    source_label: String,
    url: String,
    audio_english: bool,
) -> Result<InstallRecord, String> {
    let game = core::validate_game_dir(&game_dir)?;
    if !core::valid_language(&language) {
        return Err("Langue non prise en charge.".to_string());
    }
    let dl = core::download(&url).await?;
    core::validate_ini(&dl.bytes)?;

    let mut map = load(&app);
    let k = key(&game);
    let prev = map.get(&k).cloned();

    // Valeurs d'origine de user.cfg : conservées d'une installation à l'autre.
    let (prev_language, prev_audio) = match &prev {
        Some(r) => (r.prev_language.clone(), r.prev_audio.clone()),
        None => (
            core::read_cfg_value(&game, "g_language"),
            core::read_cfg_value(&game, "g_languageAudio"),
        ),
    };
    // Changement de langue : on retire d'abord l'ancien fichier installé par le Compagnon.
    if let Some(r) = &prev {
        if r.language != language {
            core::uninstall_ini(&game, &r.language)?;
        }
    }

    core::install_ini(&game, &language, &dl.bytes)?;
    core::set_cfg_value(&game, "g_language", Some(&language))?;
    let mut audio_set = prev.as_ref().map_or(false, |r| r.audio_set);
    if audio_english {
        core::set_cfg_value(&game, "g_languageAudio", Some("english"))?;
        audio_set = true;
    }

    let record = InstallRecord {
        source_id,
        source_label,
        language,
        url,
        etag: dl.etag,
        last_modified: dl.last_modified,
        size: dl.bytes.len() as u64,
        installed_at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0),
        prev_language,
        prev_audio,
        audio_set,
    };
    map.insert(k, record.clone());
    save(&app, &map)?;
    Ok(record)
}

#[tauri::command]
pub async fn loc_uninstall(app: AppHandle, game_dir: String) -> Result<(), String> {
    let game = core::validate_game_dir(&game_dir)?;
    let mut map = load(&app);
    let rec = map
        .remove(&key(&game))
        .ok_or("Aucune traduction installée par le Compagnon pour ce dossier.")?;
    core::uninstall_ini(&game, &rec.language)?;
    core::set_cfg_value(&game, "g_language", rec.prev_language.as_deref())?;
    if rec.audio_set {
        core::set_cfg_value(&game, "g_languageAudio", rec.prev_audio.as_deref())?;
    }
    save(&app, &map)
}

#[derive(Serialize)]
pub struct CacheInfo {
    pub root: String,
    pub exists: bool,
    pub entries: Vec<core::CacheEntry>,
    pub running: bool,
}

#[tauri::command]
pub async fn cache_scan() -> Result<CacheInfo, String> {
    blocking(|| match core::cache_root() {
        Some(root) => CacheInfo {
            exists: root.is_dir(),
            entries: core::list_cache(&root),
            root: root.to_string_lossy().to_string(),
            running: core::game_running(),
        },
        None => CacheInfo {
            root: String::new(),
            exists: false,
            entries: Vec::new(),
            running: false,
        },
    })
    .await
}

#[tauri::command]
pub async fn cache_clear(names: Vec<String>) -> Result<core::ClearReport, String> {
    blocking(move || {
        if core::game_running() {
            return Err(
                "Star Citizen est en cours d'exécution : ferme le jeu avant de vider le cache."
                    .to_string(),
            );
        }
        let root = core::cache_root().ok_or("Dossier du cache introuvable.")?;
        Ok(core::clear_cache(&root, &names))
    })
    .await?
}
