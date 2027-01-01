//! Journal de bord : lecture de `game.log` / `user.log` de Star Citizen.
//!
//! Ces fichiers peuvent dépasser le Go : on ne lit que la fin (tail) et on renvoie
//! du texte au front, qui fait le classement (sessions, catégories, recherche).

use serde::Serialize;
use std::io::{Read, Seek, SeekFrom};
use std::path::PathBuf;

#[derive(Serialize)]
pub struct LogInfo {
    pub kind: String,
    pub path: String,
    pub size: u64,
    pub modified: Option<u64>,
}

#[derive(Serialize)]
pub struct LogTail {
    pub kind: String,
    pub path: String,
    pub size: u64,
    pub tail: u64,
    pub data: String,
}

/// Le canal est le dossier qui contient `Bin64\StarCitizen.exe` (ex. …\StarCitizen\LIVE) ;
/// `game.log` et `user.log` vivent à sa racine.
fn log_path(channel_path: &str, kind: &str) -> Result<PathBuf, String> {
    let name = match kind {
        "game" => "game.log",
        "user" => "user.log",
        _ => return Err("source inconnue".into()),
    };
    let root = PathBuf::from(channel_path.trim().trim_matches('"'));
    if !root.join("Bin64").join("StarCitizen.exe").is_file() {
        return Err("Ce dossier n'est pas un canal Star Citizen valide.".into());
    }
    Ok(root.join(name))
}

/// Présence des logs d'un canal (pour afficher ce qui est disponible avant de lire).
#[tauri::command]
pub fn sc_logs_info(channel_path: String) -> Vec<LogInfo> {
    ["game", "user"]
        .iter()
        .filter_map(|kind| {
            let p = log_path(&channel_path, kind).ok()?;
            let md = std::fs::metadata(&p).ok()?;
            let modified = md
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs());
            Some(LogInfo {
                kind: kind.to_string(),
                path: p.to_string_lossy().to_string(),
                size: md.len(),
                modified,
            })
        })
        .collect()
}

/// Lit les derniers `tail` octets d'un log, en coupant proprement sur une ligne complète.
#[tauri::command]
pub fn sc_log_tail(channel_path: String, kind: String, tail: Option<u64>) -> Result<LogTail, String> {
    let max_tail = tail.unwrap_or(8 * 1024 * 1024).clamp(64 * 1024, 64 * 1024 * 1024);
    let path = log_path(&channel_path, &kind)?;
    let mut f = std::fs::File::open(&path)
        .map_err(|e| format!("{} : {}", path.to_string_lossy(), if e.kind() == std::io::ErrorKind::NotFound { "fichier introuvable".into() } else { e.to_string() }))?;
    let size = f.metadata().map_err(|e| e.to_string())?.len();
    let start = size.saturating_sub(max_tail);
    f.seek(SeekFrom::Start(start)).map_err(|e| e.to_string())?;
    let mut buf = Vec::with_capacity((size - start) as usize);
    f.read_to_end(&mut buf).map_err(|e| e.to_string())?;
    let mut text = String::from_utf8_lossy(&buf).into_owned();
    if start > 0 {
        // La première ligne est potentiellement coupée en plein milieu : on la jette.
        if let Some(i) = text.find('\n') {
            text.drain(..=i);
        }
    }
    Ok(LogTail {
        kind,
        path: path.to_string_lossy().to_string(),
        size,
        tail: max_tail,
        data: text,
    })
}
