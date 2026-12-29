//! Captures d'écran du jeu : la touche Print Screen de Star Citizen enregistre
//! une image dans le dossier `Screenshots` de l'installation. On retrouve la
//! dernière capture pour l'analyser dans la page Réputations (calage du rang).

use base64::Engine as _;
use serde::Serialize;
use std::path::PathBuf;
use std::time::SystemTime;

#[derive(Serialize)]
pub struct ShotInfo {
    /// Chemin complet de la capture trouvée.
    pub path: String,
    /// Image en data URL (prête pour <img src>).
    pub data: String,
}

const IMG_EXTS: [&str; 4] = ["jpg", "jpeg", "png", "bmp"];

/// Emplacements probables du dossier `Screenshots` de Star Citizen.
fn candidate_dirs() -> Vec<PathBuf> {
    let mut v = Vec::new();
    // Documents\Star Citizen\Screenshots (certaines versions)
    if let Ok(doc) = std::env::var("USERPROFILE") {
        let home = PathBuf::from(doc);
        v.push(home.join("Documents").join("Star Citizen").join("Screenshots"));
        v.push(home.join("Pictures").join("Star Citizen").join("Screenshots"));
    }
    // <install>\Roberts Space Industries\StarCitizen\<branche>\Screenshots (comportement historique)
    for key in ["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"] {
        if let Ok(base) = std::env::var(key) {
            let base = PathBuf::from(base);
            for branch in ["LIVE", "PTU", "EPTU", "TECH-PREVIEW"] {
                v.push(base.join("Roberts Space Industries").join("StarCitizen").join(branch).join("Screenshots"));
            }
        }
    }
    v
}

fn is_image(p: &PathBuf) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| IMG_EXTS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// Dernière capture (par date de modification) dans le dossier donné,
/// ou dans les emplacements par défaut si `dir` est vide.
#[tauri::command]
pub fn latest_screenshot(dir: Option<String>) -> Result<Option<ShotInfo>, String> {
    let dirs: Vec<PathBuf> = match dir.as_deref().map(str::trim) {
        Some(d) if !d.is_empty() => vec![PathBuf::from(d)],
        _ => candidate_dirs(),
    };

    let mut best: Option<(SystemTime, PathBuf)> = None;
    for d in dirs {
        let rd = match std::fs::read_dir(&d) {
            Ok(rd) => rd,
            Err(_) => continue, // dossier absent : on passe au candidat suivant
        };
        for e in rd.flatten() {
            let p = e.path();
            if !p.is_file() || !is_image(&p) {
                continue;
            }
            let mt = e.metadata().and_then(|m| m.modified()).unwrap_or(SystemTime::UNIX_EPOCH);
            let newer = best.as_ref().map(|(t, _)| mt > *t).unwrap_or(true);
            if newer {
                best = Some((mt, p));
            }
        }
    }

    let Some((_, path)) = best else { return Ok(None) };
    let mime = match path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase()) {
        Some(e) if e == "png" => "image/png",
        Some(e) if e == "bmp" => "image/bmp",
        _ => "image/jpeg",
    };
    let bytes = std::fs::read(&path).map_err(|e| format!("Lecture impossible : {e}"))?;
    Ok(Some(ShotInfo {
        path: path.to_string_lossy().into_owned(),
        data: format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)),
    }))
}
