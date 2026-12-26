//! Outils du jeu : installation d'une traduction (global.ini + user.cfg) et vidage du cache.
//! Module indépendant de Tauri (testable seul). Code original ATERRE Compagnon.
//!
//! Principes de sécurité :
//! - la langue doit appartenir à une liste fermée (pas de chemin fourni par l'interface) ;
//! - le dossier du jeu doit contenir `Bin64\StarCitizen.exe` ;
//! - les téléchargements sont en https, vers une liste d'hôtes autorisée (redirections comprises) ;
//! - le fichier de traduction est installé TEL QUEL (certaines licences interdisent toute modification) ;
//! - le cache n'est vidé que dans `%LOCALAPPDATA%\Star Citizen`, sur noms de dossiers validés.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const LANGUAGES: [&str; 14] = [
    "chinese_(simplified)",
    "chinese_(traditional)",
    "english",
    "french_(france)",
    "german_(germany)",
    "italian_(italy)",
    "japanese_(japan)",
    "korean_(south_korea)",
    "polish_(poland)",
    "portuguese_(brazil)",
    "spanish_(latin_america)",
    "spanish_(spain)",
    "turkish_(turkey)",
    "russian_(russia)",
];
const MAX_INI_BYTES: u64 = 80 * 1024 * 1024;
const MIN_INI_BYTES: usize = 200 * 1024;

pub fn valid_language(l: &str) -> bool {
    LANGUAGES.contains(&l)
}

pub fn host_allowed(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    [
        "raw.githubusercontent.com",
        "githubusercontent.com",
        "github.com",
        "gitlab.com",
        "codeberg.org",
        "creazi3l.com",
    ]
    .iter()
    .any(|ok| h == *ok || h.ends_with(&format!(".{ok}")))
}

/* ------------------------------ dossier du jeu ------------------------------ */

#[derive(serde::Serialize, Clone, Debug)]
pub struct Install {
    pub channel: String,
    pub path: String,
}

pub fn validate_game_dir(p: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(p.trim().trim_matches('"'));
    if !path.is_dir() {
        return Err("Ce dossier n'existe pas.".into());
    }
    if !path.join("Bin64").join("StarCitizen.exe").is_file() {
        return Err("Ce n'est pas un dossier de jeu valide : choisis le dossier du canal (par ex. …\\StarCitizen\\LIVE), celui qui contient « Bin64 ».".into());
    }
    Ok(path)
}

pub fn find_installs() -> Vec<Install> {
    let bases = [
        "Program Files\\Roberts Space Industries\\StarCitizen",
        "Roberts Space Industries\\StarCitizen",
        "Games\\Roberts Space Industries\\StarCitizen",
        "StarCitizen",
    ];
    let mut out = Vec::new();
    for channel in ["LIVE", "PTU", "EPTU", "TECH-PREVIEW"] {
        for drive in b'C'..=b'Z' {
            for base in bases {
                let path = format!("{}:\\{}\\{}", drive as char, base, channel);
                if validate_game_dir(&path).is_ok()
                    && !out
                        .iter()
                        .any(|i: &Install| i.path.eq_ignore_ascii_case(&path))
                {
                    out.push(Install {
                        channel: channel.to_string(),
                        path,
                    });
                }
            }
        }
    }
    out
}

/* ------------------------------ user.cfg ------------------------------ */

fn line_key_matches(line: &[u8], key: &str) -> bool {
    let text = String::from_utf8_lossy(line);
    let t = text.trim_start();
    if t.starts_with("--") || t.starts_with('#') || t.starts_with(';') {
        return false;
    }
    let lower = t.to_ascii_lowercase();
    let k = key.to_ascii_lowercase();
    lower.starts_with(&k)
        && lower[k.len()..]
            .chars()
            .next()
            .map_or(false, |c| c == '=' || c.is_whitespace())
}

fn line_value(line: &[u8]) -> String {
    let text = String::from_utf8_lossy(line);
    text.splitn(2, '=').nth(1).unwrap_or("").trim().to_string()
}

pub fn read_cfg_value(game: &Path, key: &str) -> Option<String> {
    let bytes = fs::read(game.join("user.cfg")).ok()?;
    let mut found = None;
    for line in bytes.split_inclusive(|b| *b == b'\n') {
        if line_key_matches(line, key) {
            found = Some(line_value(line)); // la dernière occurrence l'emporte
        }
    }
    found
}

/// Définit (`Some`) ou supprime (`None`) une clé de user.cfg en conservant le reste du fichier intact.
/// Une copie `user.cfg.aterre-backup` est faite avant la première modification.
pub fn set_cfg_value(game: &Path, key: &str, value: Option<&str>) -> Result<(), String> {
    let path = game.join("user.cfg");
    let original = fs::read(&path).unwrap_or_default();
    if path.is_file() {
        let bak = game.join("user.cfg.aterre-backup");
        if !bak.exists() {
            fs::copy(&path, &bak)
                .map_err(|e| format!("Sauvegarde de user.cfg impossible : {e}"))?;
        }
    }
    let crlf = original.windows(2).any(|w| w == b"\r\n") || original.is_empty();
    let eol: &[u8] = if crlf { b"\r\n" } else { b"\n" };

    let mut out: Vec<u8> = Vec::with_capacity(original.len() + 64);
    let mut replaced = false;
    for line in original.split_inclusive(|b| *b == b'\n') {
        if line_key_matches(line, key) {
            if let Some(v) = value {
                if !replaced {
                    out.extend_from_slice(format!("{key} = {v}").as_bytes());
                    out.extend_from_slice(eol);
                    replaced = true;
                }
            } // None : la ligne est supprimée ; doublons : supprimés
        } else {
            out.extend_from_slice(line);
        }
    }
    if let (Some(v), false) = (value, replaced) {
        if !out.is_empty() && !out.ends_with(b"\n") {
            out.extend_from_slice(eol);
        }
        out.extend_from_slice(format!("{key} = {v}").as_bytes());
        out.extend_from_slice(eol);
    }
    fs::write(&path, out).map_err(|e| format!("Écriture de user.cfg impossible : {e}"))
}

/* ------------------------------ global.ini ------------------------------ */

pub fn validate_ini(bytes: &[u8]) -> Result<(), String> {
    if bytes.len() < MIN_INI_BYTES {
        return Err(
            "Le fichier téléchargé est trop petit pour être une traduction complète.".into(),
        );
    }
    let head = String::from_utf8_lossy(&bytes[..bytes.len().min(2048)]).to_ascii_lowercase();
    if head.contains("<html") || head.contains("<!doctype") {
        return Err("Le serveur a renvoyé une page web au lieu du fichier de traduction.".into());
    }
    let sample = String::from_utf8_lossy(&bytes[..bytes.len().min(200_000)]);
    let kv = sample
        .lines()
        .filter(|l| {
            let l = l.trim_start_matches('\u{feff}');
            !l.starts_with('#') && !l.starts_with(';') && l.find('=').map_or(false, |i| i > 0)
        })
        .count();
    if kv < 100 {
        return Err(
            "Le fichier ne ressemble pas à un global.ini (trop peu de lignes « clé=valeur »)."
                .into(),
        );
    }
    Ok(())
}

fn lang_dir(game: &Path, lang: &str) -> Result<PathBuf, String> {
    if !valid_language(lang) {
        return Err("Langue non prise en charge.".into());
    }
    Ok(game.join("data").join("Localization").join(lang))
}

/// Écrit global.ini tel quel. Sauvegarde un éventuel fichier existant (une seule fois). Retourne `true` si une sauvegarde a été faite.
pub fn install_ini(game: &Path, lang: &str, bytes: &[u8]) -> Result<bool, String> {
    validate_ini(bytes)?;
    let dir = lang_dir(game, lang)?;
    fs::create_dir_all(&dir)
        .map_err(|e| format!("Création du dossier Localization impossible : {e}"))?;
    let target = dir.join("global.ini");
    let mut backed_up = false;
    if target.is_file() {
        let bak = dir.join("global.ini.aterre-backup");
        if !bak.exists() {
            fs::copy(&target, &bak)
                .map_err(|e| format!("Sauvegarde de global.ini impossible : {e}"))?;
            backed_up = true;
        }
    }
    let tmp = dir.join("global.ini.aterre-tmp");
    fs::write(&tmp, bytes).map_err(|e| format!("Écriture impossible : {e}"))?;
    fs::rename(&tmp, &target).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("Remplacement de global.ini impossible : {e}")
    })?;
    Ok(backed_up)
}

/// Retire la traduction : restaure la sauvegarde si elle existe, sinon supprime le fichier installé.
pub fn uninstall_ini(game: &Path, lang: &str) -> Result<(), String> {
    let dir = lang_dir(game, lang)?;
    let target = dir.join("global.ini");
    let bak = dir.join("global.ini.aterre-backup");
    if bak.is_file() {
        fs::copy(&bak, &target).map_err(|e| format!("Restauration impossible : {e}"))?;
        let _ = fs::remove_file(&bak);
    } else if target.is_file() {
        fs::remove_file(&target).map_err(|e| format!("Suppression impossible : {e}"))?;
    }
    Ok(())
}

/* ------------------------------ réseau ------------------------------ */

pub struct Downloaded {
    pub bytes: Vec<u8>,
    pub etag: Option<String>,
    pub last_modified: Option<String>,
}

#[derive(serde::Serialize, Default, Clone, Debug)]
pub struct RemoteMeta {
    pub etag: Option<String>,
    pub last_modified: Option<String>,
    pub size: Option<u64>,
}

fn client(allow: fn(&str) -> bool) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(concat!("ATERRE-Compagnon/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(180))
        .redirect(reqwest::redirect::Policy::custom(move |attempt| {
            let ok =
                attempt.url().scheme() == "https" && attempt.url().host_str().map_or(false, allow);
            if ok && attempt.previous().len() < 5 {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .build()
        .map_err(|e| e.to_string())
}

fn check_url(url: &str, allow: fn(&str) -> bool, https_only: bool) -> Result<(), String> {
    let u = reqwest::Url::parse(url).map_err(|_| "Adresse invalide.".to_string())?;
    if https_only && u.scheme() != "https" {
        return Err("Seules les adresses https sont autorisées.".into());
    }
    match u.host_str() {
        Some(h) if allow(h) => Ok(()),
        _ => Err("Source non autorisée : l'hébergeur n'est pas dans la liste de confiance.".into()),
    }
}

fn header(resp: &reqwest::Response, name: &str) -> Option<String> {
    resp.headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned)
}

pub async fn download(url: &str) -> Result<Downloaded, String> {
    download_with(url, host_allowed, true).await
}

pub async fn download_with(
    url: &str,
    allow: fn(&str) -> bool,
    https_only: bool,
) -> Result<Downloaded, String> {
    check_url(url, allow, https_only)?;
    let resp = client(allow)?
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Téléchargement impossible : {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("La source a répondu {}.", resp.status()));
    }
    if resp.content_length().map_or(false, |n| n > MAX_INI_BYTES) {
        return Err("Fichier trop volumineux.".into());
    }
    let etag = header(&resp, "etag");
    let last_modified = header(&resp, "last-modified");
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Téléchargement interrompu : {e}"))?;
    if bytes.len() as u64 > MAX_INI_BYTES {
        return Err("Fichier trop volumineux.".into());
    }
    Ok(Downloaded {
        bytes: bytes.to_vec(),
        etag,
        last_modified,
    })
}

pub async fn head(url: &str) -> Result<RemoteMeta, String> {
    head_with(url, host_allowed, true).await
}

pub async fn head_with(
    url: &str,
    allow: fn(&str) -> bool,
    https_only: bool,
) -> Result<RemoteMeta, String> {
    check_url(url, allow, https_only)?;
    let resp = client(allow)?
        .head(url)
        .send()
        .await
        .map_err(|e| format!("Vérification impossible : {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("La source a répondu {}.", resp.status()));
    }
    Ok(RemoteMeta {
        etag: header(&resp, "etag"),
        last_modified: header(&resp, "last-modified"),
        size: header(&resp, "content-length").and_then(|v| v.parse().ok()),
    })
}

/* ------------------------------ cache ------------------------------ */

#[derive(serde::Serialize, Clone, Debug)]
pub struct CacheEntry {
    pub name: String,
    pub size: u64,
    pub is_dir: bool,
}

#[derive(serde::Serialize, Default, Debug)]
pub struct ClearReport {
    pub deleted: u32,
    pub freed: u64,
    pub failed: Vec<String>,
}

pub fn cache_root() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(|p| PathBuf::from(p).join("Star Citizen"))
}

fn dir_size(p: &Path) -> u64 {
    let Ok(rd) = fs::read_dir(p) else { return 0 };
    rd.flatten()
        .map(|e| match e.metadata() {
            Ok(m) if m.is_dir() => dir_size(&e.path()),
            Ok(m) => m.len(),
            Err(_) => 0,
        })
        .sum()
}

pub fn list_cache(root: &Path) -> Vec<CacheEntry> {
    let Ok(rd) = fs::read_dir(root) else {
        return Vec::new();
    };
    let mut v: Vec<CacheEntry> = rd
        .flatten()
        .filter_map(|e| {
            let m = e.metadata().ok()?;
            Some(CacheEntry {
                name: e.file_name().to_string_lossy().to_string(),
                size: if m.is_dir() {
                    dir_size(&e.path())
                } else {
                    m.len()
                },
                is_dir: m.is_dir(),
            })
        })
        .collect();
    v.sort_by(|a, b| b.size.cmp(&a.size));
    v
}

/// Supprime uniquement des éléments DIRECTEMENT présents dans `root`, désignés par leur nom.
pub fn clear_cache(root: &Path, names: &[String]) -> ClearReport {
    let mut r = ClearReport::default();
    for name in names {
        let bad = name.is_empty() || name == "." || name == ".." || name.contains(['/', '\\', ':']);
        if bad {
            r.failed.push(format!("{name} (nom refusé)"));
            continue;
        }
        let p = root.join(name);
        let Ok(meta) = fs::symlink_metadata(&p) else {
            continue;
        };
        let size = if meta.is_dir() {
            dir_size(&p)
        } else {
            meta.len()
        };
        let res = if meta.is_dir() && !meta.file_type().is_symlink() {
            fs::remove_dir_all(&p)
        } else {
            fs::remove_file(&p)
        };
        match res {
            Ok(_) => {
                r.deleted += 1;
                r.freed += size;
            }
            Err(e) => r.failed.push(format!("{name} ({e})")),
        }
    }
    r
}

/* ------------------------------ processus ------------------------------ */

pub fn game_running() -> bool {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::OnceLock;
    use std::time::Duration;

    static GAME_RUNNING: AtomicBool = AtomicBool::new(true);
    static STARTED: OnceLock<()> = OnceLock::new();

    #[cfg(windows)]
    fn tasklist_check() -> bool {
        use std::os::windows::process::CommandExt;
        let out = std::process::Command::new("tasklist")
            .args(["/FI", "IMAGENAME eq StarCitizen.exe", "/NH"])
            .creation_flags(0x0800_0000)
            .output();
        if let Ok(o) = out {
            return String::from_utf8_lossy(&o.stdout)
                .to_ascii_lowercase()
                .contains("starcitizen.exe");
        }
        false
    }
    #[cfg(not(windows))]
    fn tasklist_check() -> bool {
        false
    }

    // tasklist.exe coûte des centaines de ms : le sondage tourne sur un thread dédié,
    // JAMAIS sur le thread UI (c'était la cause des gelades du compagnon toutes les 5 s).
    STARTED.get_or_init(|| {
        std::thread::spawn(|| loop {
            let r = tasklist_check();
            GAME_RUNNING.store(r, Ordering::Relaxed);
            std::thread::sleep(Duration::from_secs(3));
        });
    });
    GAME_RUNNING.load(Ordering::Relaxed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("aterre-gt-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn fake_game(name: &str) -> PathBuf {
        let g = tmp(name);
        fs::create_dir_all(g.join("Bin64")).unwrap();
        fs::write(g.join("Bin64").join("StarCitizen.exe"), b"x").unwrap();
        g
    }

    fn fake_ini() -> Vec<u8> {
        let mut s = String::from("# test\n");
        for i in 0..20000 {
            s.push_str(&format!(
                "key_{i}=Valeur numéro {i} avec du texte assez long pour la taille\n"
            ));
        }
        s.into_bytes()
    }

    #[test]
    fn game_dir_validation() {
        let g = fake_game("val");
        assert!(validate_game_dir(g.to_str().unwrap()).is_ok());
        assert!(validate_game_dir(tmp("empty").to_str().unwrap()).is_err());
        assert!(validate_game_dir("C:\\n'existe\\pas").is_err());
    }

    #[test]
    fn cfg_set_replace_and_remove_keeps_rest() {
        let g = tmp("cfg");
        fs::write(g.join("user.cfg"), "r_displayinfo = 3\r\n-- g_language = commentaire\r\ng_language = english\r\ng_languageAudio = french_(france)\r\nautre=1").unwrap();
        assert_eq!(read_cfg_value(&g, "g_language").as_deref(), Some("english"));
        assert_eq!(
            read_cfg_value(&g, "g_languageAudio").as_deref(),
            Some("french_(france)")
        );
        set_cfg_value(&g, "g_language", Some("french_(france)")).unwrap();
        let txt = fs::read_to_string(g.join("user.cfg")).unwrap();
        assert!(txt.contains("g_language = french_(france)\r\n"), "{txt}");
        assert!(txt.contains("-- g_language = commentaire"));
        assert!(txt.contains("g_languageAudio = french_(france)"));
        assert!(txt.contains("r_displayinfo = 3") && txt.contains("autre=1"));
        assert!(g.join("user.cfg.aterre-backup").is_file());
        set_cfg_value(&g, "g_language", None).unwrap();
        assert_eq!(read_cfg_value(&g, "g_language"), None);
        assert!(fs::read_to_string(g.join("user.cfg"))
            .unwrap()
            .contains("g_languageAudio"));
    }

    #[test]
    fn cfg_created_when_missing_and_appended_without_newline() {
        let g = tmp("cfg2");
        set_cfg_value(&g, "g_language", Some("german_(germany)")).unwrap();
        assert_eq!(
            read_cfg_value(&g, "g_language").as_deref(),
            Some("german_(germany)")
        );
        let g2 = tmp("cfg3");
        fs::write(g2.join("user.cfg"), "a=1").unwrap();
        set_cfg_value(&g2, "g_language", Some("english")).unwrap();
        assert_eq!(
            fs::read_to_string(g2.join("user.cfg")).unwrap(),
            "a=1\ng_language = english\n"
        );
    }

    #[test]
    fn ini_validation_and_install_uninstall() {
        assert!(validate_ini(b"<html>oops</html>").is_err());
        assert!(validate_ini(&vec![b'a'; 300_000]).is_err());
        let g = fake_game("ini");
        let ini = fake_ini();
        assert!(validate_ini(&ini).is_ok());
        assert!(install_ini(&g, "../evil", &ini).is_err());
        assert!(!install_ini(&g, "french_(france)", &ini).unwrap());
        let t = g
            .join("data")
            .join("Localization")
            .join("french_(france)")
            .join("global.ini");
        assert_eq!(fs::read(&t).unwrap(), ini); // identique octet pour octet
                                                // réinstallation : le fichier existant est sauvegardé une seule fois
        assert!(install_ini(&g, "french_(france)", &ini).unwrap());
        assert!(!install_ini(&g, "french_(france)", &ini).unwrap());
        uninstall_ini(&g, "french_(france)").unwrap();
        assert!(t.is_file()); // restauré depuis la sauvegarde
    }

    #[test]
    fn cache_clear_is_confined_to_root() {
        let root = tmp("cache");
        fs::create_dir_all(root.join("sc-alpha-5.0").join("shaders")).unwrap();
        fs::write(
            root.join("sc-alpha-5.0").join("shaders").join("a.bin"),
            vec![1u8; 4096],
        )
        .unwrap();
        fs::write(root.join("loose.txt"), b"abc").unwrap();
        let outside = tmp("outside");
        fs::write(outside.join("precieux.txt"), b"keep").unwrap();
        let list = list_cache(&root);
        assert_eq!(list.len(), 2);
        assert!(list
            .iter()
            .any(|e| e.name == "sc-alpha-5.0" && e.size == 4096));
        let rep = clear_cache(
            &root,
            &[
                "..".into(),
                "../outside".into(),
                "a\\b".into(),
                "C:x".into(),
            ],
        );
        assert_eq!(rep.deleted, 0);
        assert_eq!(rep.failed.len(), 4);
        assert!(outside.join("precieux.txt").is_file());
        let rep = clear_cache(
            &root,
            &[
                "sc-alpha-5.0".into(),
                "loose.txt".into(),
                "inexistant".into(),
            ],
        );
        assert_eq!(rep.deleted, 2);
        assert_eq!(rep.freed, 4096 + 3);
        assert!(root.is_dir() && list_cache(&root).is_empty());
    }

    #[test]
    fn hosts() {
        assert!(host_allowed("raw.githubusercontent.com"));
        assert!(host_allowed("objects.githubusercontent.com"));
        assert!(host_allowed("creazi3l.com"));
        assert!(!host_allowed("evilgithub.com"));
        assert!(!host_allowed("github.com.evil.io"));
        assert!(valid_language("french_(france)") && !valid_language("french"));
    }

    #[tokio::test]
    async fn download_and_head_against_local_server() {
        use std::io::{Read, Write};
        let ini = fake_ini();
        let body = ini.clone();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for stream in listener.incoming().take(3) {
                let mut s = stream.unwrap();
                let mut buf = [0u8; 2048];
                let n = s.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]).to_string();
                let is_head = req.starts_with("HEAD");
                let hdr = format!("HTTP/1.1 200 OK\r\nETag: \"abc123\"\r\nLast-Modified: Sat, 19 Dec 2026 10:00:00 GMT\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len());
                s.write_all(hdr.as_bytes()).unwrap();
                if !is_head {
                    s.write_all(&body).unwrap();
                }
            }
        });
        let url = format!("http://127.0.0.1:{port}/global.ini");
        assert!(download(&url).await.is_err()); // http + hôte non autorisé : refusé
        let d = download_with(&url, |_| true, false).await.unwrap();
        assert_eq!(d.bytes, ini);
        assert_eq!(d.etag.as_deref(), Some("\"abc123\""));
        let m = head_with(&url, |_| true, false).await.unwrap();
        assert_eq!(m.etag.as_deref(), Some("\"abc123\""));
        assert_eq!(m.size, Some(ini.len() as u64));
    }
}
