/* Lecture des binds Star Citizen : action → touche (socle du cockpit cliquable, Phase A). */

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Serialize, Clone)]
pub struct BindAction {
    pub action: String,
    pub input: String,
    pub mods: Vec<String>,
    pub key: String,
    pub mode: String,
}

#[derive(Serialize, Clone)]
pub struct BindMap {
    pub name: String,
    pub actions: Vec<BindAction>,
}

#[derive(Serialize, Clone)]
pub struct BindFile {
    pub file: String,
    pub profile: String,
    pub modified: u64,
    pub maps: Vec<BindMap>,
    pub total: usize,
}

const PROFILES: [&str; 6] = ["LIVE", "PTU", "EPTU", "EVOCATI_TEST", "TECH-PROFILE", "HOTFIX"];

/// Racines plausibles de l'installation (Documents de l'utilisateur + disques habituels).
fn roots() -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Ok(home) = std::env::var("USERPROFILE") {
        out.push(PathBuf::from(format!(r"{home}\Documents")));
    }
    out.push(PathBuf::from(r"C:\Program Files"));
    for d in ["C:", "D:", "E:", "F:", "G:"] {
        out.push(PathBuf::from(d));
    }
    out
}

/// Dossiers `controls/mappings` candidats, triés par-distance décroissante de modification du plus récent fichier.
pub fn find_binds_dirs() -> Vec<PathBuf> {
    let mut found: Vec<(u64, PathBuf)> = Vec::new();
    for root in roots() {
        for profile in PROFILES {
            for base in [
                root.join(format!(r"StarCitizen\{profile}\user\client\0\controls\mappings")),
                root.join(format!(r"Roberts Space Industries\StarCitizen\{profile}\user\client\0\controls\mappings")),
                root.join(format!(r"Roberts Space Industries\{profile}\user\client\0\controls\mappings")),
                root.join(format!(r"Star Citizen\{profile}\user\client\0\controls\mappings")),
                root.join(format!(r"Roberts Space Industries\Star Citizen\{profile}\user\client\0\controls\mappings")),
                root.join(format!(r"Roberts Space Industries\Star Citizen\{profile}\USER\client\0\controls\mappings")),
            ] {
                if base.is_dir() {
                    let newest = newest_mtime(&base);
                    // Dédoublonnage : même chemin normalisé, on garde la découverte la plus récente.
                    let key = base.clone().into_os_string().to_ascii_lowercase();
                    if !found.iter().any(|(_, p)| p.clone().into_os_string().to_ascii_lowercase() == key) {
                        found.push((newest, base));
                    }
                }
            }
        }
    }
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.into_iter().map(|(_, p)| p).collect()
}

fn newest_mtime(dir: &Path) -> u64 {
    let mut max = 0;
    if let Ok(rd) = fs::read_dir(dir) {
        for e in rd.flatten() {
            if let Ok(md) = e.metadata() {
                if let Ok(t) = md.modified() {
                    if let Ok(n) = t.duration_since(SystemTime::UNIX_EPOCH) {
                        max = max.max(n.as_secs());
                    }
                }
            }
        }
    }
    max
}

/// Découpe un input SC 4.x (« kb1_lalt+minus ») : appareil, modificateurs, touche.
fn split_input(input: &str) -> (Vec<String>, String) {
    let mut body = input.to_string();
    // Ancien format « keyboard1\tKEY_Y » → normalise en « kb1_KEY_Y »
    for dev in ["keyboard1", "keyboard2", "joystick1", "joystick2", "gamepad1"] {
        if let Some(rest) = body.strip_prefix(&format!("{dev}\t")) {
            body = format!("kb1_{rest}");
            break;
        }
    }
    if let Some(pos) = body.find('_') {
        let (dev, rest) = body.split_at(pos);
        let rest = &rest[1..];
        let parts: Vec<String> = rest.split('+').map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).collect();
        if let Some(key) = parts.last() {
            let mods = parts[..parts.len() - 1].to_vec();
            let _ = dev;
            return (mods, key.clone());
        }
    }
    (Vec::new(), body)
}

/// Joli nom de touche pour l'affichage (Phase A : volontairement succinct).
#[allow(dead_code)] // utilisé par le cockpit cliquable (Phase B)
pub fn pretty_key(key: &str) -> String {
    let k = key.trim();
    let k = k.strip_prefix("Key").unwrap_or(k);
    let lower = k.to_ascii_lowercase();
    let s: &str = match lower.as_str() {
        "minus" => "-", "equals" => "=", "comma" => ",", "period" => ".", "slash" => "/",
        "backslash" => "\\", "semicolon" => ";", "apostrophe" => "'", "bracketleft" => "[",
        "bracketright" => "]", "space" => "ESPACE", "enter" => "ENTRÉE", "tab" => "TAB",
        "backspace" => "RET. ARR", "escape" => "ÉCHAP", "capslock" => "MAJ. FIXE",
        "lshift" | "rshift" => "MAJ", "lctrl" | "rctrl" => "CTRL", "lalt" | "ralt" => "ALT",
        "left" => "←", "right" => "→", "up" => "↑", "down" => "↓",
        "np_1" => "NUM 1", "np_2" => "NUM 2", "np_3" => "NUM 3", "np_4" => "NUM 4",
        "np_5" => "NUM 5", "np_6" => "NUM 6", "np_7" => "NUM 7", "np_8" => "NUM 8",
        "np_9" => "NUM 9", "np_0" => "NUM 0", "np_add" => "NUM +", "np_subtract" => "NUM −",
        "np_multiply" => "NUM ×", "np_divide" => "NUM ÷", "np_decimal" => "NUM .",
        _ => "",
    };
    if !s.is_empty() {
        return s.to_string();
    }
    if lower.starts_with("mouse") {
        return format!("Souris {}", &lower[5..]);
    }
    if lower.starts_with("jv_") || lower.starts_with("joystick") {
        return format!("Joyst. {lower}");
    }
    lower.to_ascii_uppercase()
}

/// Analyse un fichier de binds XML (ActionMaps) sans dépendance : le format est généré à la machine
/// et très régulier (balises <actionmap>, <action>, <rebind|addbind input="...">).
pub fn parse_binds_xml(text: &str, fallback_profile: &str) -> (String, Vec<BindMap>) {
    let mut profile = extract_attr(text, "profileName").unwrap_or_default();
    if profile.trim().is_empty() {
        profile = fallback_profile.to_string(); // ancien format : pas de profileName
    }
    let mut maps: Vec<BindMap> = Vec::new();
    let mut pos = 0usize;
    // On parcourt séquentiellement : <actionmap ...> ... </actionmap>, en gérant l'imbrication d'actions.
    while let Some(off) = text[pos..].find("<actionmap ") {
        let start = pos + off;
        let nm_off = match text[start..].find("</actionmap>") {
            None => break,
            Some(x) => start + x,
        };
        let block = &text[start..nm_off];
        let map_name = extract_attr(block, "name").unwrap_or_default();
        let mut actions: Vec<BindAction> = Vec::new();
        let mut a = 0usize;
        // Segments d'action : soit <action ...><rebind/></action> (moderne), soit <action ... /> auto-fermée (hérité).
        while let Some(o) = block[a..].find("<action ") {
            let astart = a + o;
            // On cherche le tag suivant en partant APRÈS le '<' courant (sinon on se retrouve soi-même).
            let rest = &block[astart + 1..];
            let aend = rest
                .find("<action ")
                .map(|x| astart + 1 + x)
                .unwrap_or(block.len()); // le bloc s'arrête avant </actionmap>
            let ab = &block[astart..aend];
            let aname = extract_attr(ab, "name").unwrap_or_default();
            let mode = extract_attr(ab, "activationMode").unwrap_or_default();
            let mut pushed = false;
            for input in all_attrs(ab, "input") {
                let (mods, key) = split_input(&input);
                if key.is_empty() { continue; }
                actions.push(BindAction { action: aname.clone(), input: input.clone(), mods, key, mode: mode.clone() });
                pushed = true;
            }
            if !pushed {
                // Ancien format : la touche est un attribut direct (keyboard="ralt+y", vide → ' ')
                for kb in all_attrs(ab, "keyboard") {
                    let kb = kb.trim().to_string();
                    if kb.is_empty() { continue; }
                    let (mods, key) = split_input(&format!("kb1_{kb}"));
                    if key.is_empty() { continue; }
                    actions.push(BindAction { action: aname.clone(), input: kb, mods, key, mode: mode.clone() });
                }
            }
            a = aend;
        }
        if !actions.is_empty() {
            maps.push(BindMap { name: map_name, actions: actions });
        }
        pos = nm_off + "</actionmap>".len();
    }
    (profile, maps)
}

fn extract_attr(text: &str, attr: &str) -> Option<String> {
    let pat = format!("{attr}=\"");
    let o = text.find(&pat)? + pat.len();
    let end = text[o..].find('"')? + o;
    Some(text[o..end].to_string())
}

fn all_attrs(text: &str, attr: &str) -> Vec<String> {
    let pat = format!("{attr}=\"");
    let mut out = Vec::new();
    let mut from = 0usize;
    while let Some(o) = text[from..].find(&pat) {
        let start = from + o + pat.len();
        if let Some(end) = text[start..].find('"') {
            out.push(text[start..start + end].to_string());
            from = start + end;
        } else { break; }
    }
    out
}

/// Lit tous les fichiers *.xml (ActionMaps) d'un dossier mappings.
pub fn read_binds_dir(path: &Path) -> Result<Vec<BindFile>, String> {
    if !path.is_dir() {
        return Err(format!("Dossier introuvable : {}", path.display()));
    }
    let mut files: Vec<BindFile> = Vec::new();
    let rd = fs::read_dir(path).map_err(|e| e.to_string())?;
    for entry in rd.flatten() {
        let p = entry.path();
        if p.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("xml")) != Some(true) {
            continue;
        }
        let text = match fs::read_to_string(&p) {
            Ok(t) => t,
            Err(_) => continue, // encodage exotique : on passe
        };
        if !text.contains("<ActionMaps") && !text.contains("<actionmap") {
            continue; // pas un fichier de binds
        }
        let (profile, maps) = parse_binds_xml(
            &text,
            p.file_stem().and_then(|f| f.to_str()).unwrap_or("profile"),
        );
        let total: usize = maps.iter().map(|m| m.actions.len()).sum();
        if total == 0 {
            continue;
        }
        let modified = entry
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| t.duration_since(SystemTime::UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        files.push(BindFile {
            file: p.file_name().and_then(|f| f.to_str()).unwrap_or("?").to_string(),
            profile,
            modified,
            maps,
            total,
        });
    }
    files.sort_by(|a, b| b.modified.cmp(&a.modified));
    Ok(files)
}

/// Entrée pour un contrôle Tauri : trouve les dossiers candidats et les retourne en chaînes.
#[tauri::command]
pub fn binds_find_dirs() -> Result<Vec<String>, String> {
    let dirs = find_binds_dirs();
    Ok(dirs.iter().map(|p| p.to_string_lossy().to_string()).collect())
}

/// Analyse un dossier de mappings choisi par le joueur.
#[tauri::command]
pub fn binds_read(path: String) -> Result<Vec<BindFile>, String> {
    read_binds_dir(Path::new(&path))
}

#[cfg(test)]
mod tests {
    use super::*;

    const GAME_MAPPINGS: &str = r"D:\Roberts Space Industries\StarCitizen\LIVE\user\client\0\controls\mappings";

    #[test]
    fn parse_real_files() {
        let dir = Path::new(GAME_MAPPINGS);
        if !dir.is_dir() {
            return; // machine sans l'installation : rien à tester
        }
        let files = read_binds_dir(dir).expect("lecture mappings");
        assert!(!files.is_empty(), "aucun fichier de binds reconnu");
        for f in &files {
            println!("- {} : profil « {} », {} groupes, {} actions", f.file, f.profile, f.maps.len(), f.total);
        }
        // Le profil stelliverse est le gros fichier ; il doit contenir des groupes connus
        let st = files.iter().find(|f| f.file.contains("stelliverse")).expect("stelliverse présent");
        assert!(st.maps.iter().any(|m| m.name == "spaceship_general"), "groupe spaceship_general manquant");
        // ancien format : v_eject keyboard="ralt+y"
        let ej = st.maps.iter().flat_map(|m| &m.actions).find(|a| a.action == "v_eject").expect("v_eject dans stelliverse");
        assert_eq!(ej.key, "y");
        assert!(ej.mods.contains(&"ralt".to_string()));
        // mykeybd : format kb1_ralt+minus
        if let Some(mk) = files.iter().find(|f| f.file == "mykeybd.xml") {
            let door = mk.maps.iter().flat_map(|m| &m.actions).find(|a| a.action == "v_toggle_all_doorlocks");
            let a = door.expect("action v_toggle_all_doorlocks dans mykeybd");
            assert_eq!(a.mods, vec!["ralt"]);
            assert_eq!(a.key, "minus");
            assert_eq!(pretty_key(&a.key), "-");
        }
    }
}
