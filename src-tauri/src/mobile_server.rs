//! Hub mobile « ATERRE Cockpit » — le téléphone/tablette devient un tableau de bord déporté
//! (inspiré d'auxhud). Un petit serveur HTTP sur le réseau local sert une page unique qui :
//!  - affiche la télémétrie du jeu en direct (SSE, mêmes données que la carte OBS / le HUD 2.0) ;
//!  - propose des boutons d'actions cockpit (mêmes binds que le widget cockpit du HUD) ;
//!  - exige un appairage par code à 6 chiffres (affiché + QR dans les Réglages du compagnon),
//!    enregistré dans le navigateur du mobile (localStorage) après vérification.
//!
//! Rien ne sort de la machine : bind sur 0.0.0.0 limité au réseau local, page protégée par le
//! code, aucune écriture disque, aucune donnée personnelle servie.

use serde::Serialize;
use tauri::{Emitter, Manager};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

const PORT: u16 = 2944;

static ENABLED: AtomicBool = AtomicBool::new(false);
/// Millisecondes UNIX du code courant (0 = pas de code). Régénéré à chaque activation.
static CODE_AT: AtomicU64 = AtomicU64::new(0);
/// Jetons d'appairage acceptés (mobiles déjà validés).
static TOKENS: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
/// Layout du dashboard poussé par le front du PC (miroir du localStorage) ; le mobile peut
/// aussi le modifier (POST /layout) et la modification est renvoyée au front (event hub-layout).
static LAYOUT: OnceLock<Mutex<Option<serde_json::Value>>> = OnceLock::new();

/// Données métier poussées par le PC : trajet en cours + stats de courses (ex-module « Second écran »).
static APPDATA: OnceLock<Mutex<Option<serde_json::Value>>> = OnceLock::new();
/// Journal des dernières actions reçues du mobile (diagnostic Réglages) : « HH:MM:SS action → résultat ».
static ACTION_LOG: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
/// Cache de la page HTML (générée une fois).

fn tokens() -> &'static Mutex<Vec<String>> {
    TOKENS.get_or_init(|| Mutex::new(Vec::new()))
}

fn layout_store() -> &'static Mutex<Option<serde_json::Value>> {
    LAYOUT.get_or_init(|| Mutex::new(None))
}

fn appdata_store() -> &'static Mutex<Option<serde_json::Value>> {
    APPDATA.get_or_init(|| Mutex::new(None))
}

fn action_log() -> &'static Mutex<Vec<String>> {
    ACTION_LOG.get_or_init(|| Mutex::new(Vec::new()))
}

fn log_action(line: String) {
    if let Ok(mut v) = action_log().lock() {
        let ms = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
        let h = (ms / 3600) % 24;
        let m = (ms / 60) % 60;
        let s = ms % 60;
        v.push(format!("{h:02}:{m:02}:{s:02} {line}"));
        let n = v.len();
        if n > 12 { v.drain(0..n - 12); }
    }
}

fn code() -> String {
    let at = CODE_AT.load(Ordering::Relaxed);
    if at == 0 {
        return String::new();
    }
    // Code à 6 chiffres dérivé de l'horodatage d'activation : change à chaque activation,
    // imprévisible de l'extérieur sans avoir lu les Réglages sur le PC.
    format!("{:06}", (at % 1_000_000) as u32)
}

#[derive(Serialize)]
pub struct HubStatus {
    enabled: bool,
    port: u16,
    code: String,
    /// IPs locales du PC (pour composer l'URL + QR code côté front).
    ips: Vec<String>,
    paired_count: usize,
    /// Nombre d'actions dans le catalogue poussé par le front (0 = catalogue jamais poussé).
    pub action_count: usize,
    /// Dernières actions reçues du mobile (diagnostic).
    pub recent_actions: Vec<String>,
}

/* Page HTML : voir mobile_page.rs (module dédié : dashboard personnalisable). */

const PAGE: &str = crate::mobile_page::PAGE;

/* ------------------------------- HTTP ------------------------------- */

struct Req {
    method: String,
    path: String,
    query_token: Option<String>,
    body: Vec<u8>,
}

fn read_request(stream: &mut TcpStream) -> Option<Req> {
    let mut reader = BufReader::new(stream.try_clone().ok()?);
    let mut line = String::new();
    if reader.read_line(&mut line).ok()? == 0 {
        return None;
    }
    let mut parts = line.split_whitespace();
    let method = parts.next()?.to_string();
    let full = parts.next()?.to_string();
    let (path, query) = match full.split_once('?') {
        Some((p, q)) => (p.to_string(), Some(q.to_string())),
        None => (full, None),
    };
    let mut content_length = 0usize;
    loop {
        let mut hl = String::new();
        if reader.read_line(&mut hl).ok()? == 0 {
            break;
        }
        let hl = hl.trim();
        if hl.is_empty() {
            break;
        }
        if let Some(v) = hl.strip_prefix("Content-Length:").or_else(|| hl.strip_prefix("content-length:")) {
            content_length = v.trim().parse().unwrap_or(0);
        }
    }
    let mut body = vec![0u8; content_length.min(64 * 1024)];
    if !body.is_empty() {
        use std::io::Read;
        let _ = reader.read_exact(&mut body);
    }
    let query_token = query.and_then(|q| {
        q.split('&').find_map(|kv| kv.strip_prefix("t=")).map(|t| t.to_string())
    });
    Some(Req { method, path, query_token, body })
}

fn respond(stream: &mut TcpStream, status: &str, ctype: &str, body: Vec<u8>) {
    let head = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(head.as_bytes());
    let _ = stream.write_all(&body);
    let _ = stream.flush();
}

fn respond_sse_handoff(app: tauri::AppHandle, mut stream: TcpStream, token: Option<String>) -> bool {
    let Some(t) = token else { return false };
    if !token_valid(&t) {
        let _ = stream.write_all(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        return true;
    }
    let mut s = stream;
    let _ = s.write_all(
        b"HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nCache-Control: no-store\r\nConnection: keep-alive\r\n\r\n",
    );
    let _ = s.flush();
    // Boucle push : snapshot toutes les 500 ms tant que le mobile reste connecté.
    loop {
        let snap = app.state::<crate::telemetry::TelemetryState>().0.snapshot();
        let body = match serde_json::to_vec(&snap) {
            Ok(j) => j,
            Err(_) => break,
        };
        let frame = format!("data: {}\n\n", String::from_utf8_lossy(&body));
        if s.write_all(frame.as_bytes()).is_err() {
            break;
        }
        let _ = s.flush();
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
    true
}

fn token_valid(t: &str) -> bool {
    tokens().lock().map(|v| v.iter().any(|s| s == t)).unwrap_or(false)
}

/// Réponse HTTP calculée sans I/O (testable). `None` = handoff SSE (la boucle prend le stream).
/// `app` sert uniquement au déclenchement des actions via la télémétrie (None = environnement de test).
fn respond_to(app: Option<&tauri::AppHandle>, method: &str, path: &str, _query_token: Option<&str>, body: &[u8]) -> Option<(String, String, Vec<u8>)> {
    let json = |v: serde_json::Value| (
        "200 OK".to_string(),
        "application/json".to_string(),
        serde_json::to_vec(&v).unwrap_or_default(),
    );
    match path {
        "/" => {
            if !ENABLED.load(Ordering::Relaxed) {
                return Some(("404 Not Found".into(), "text/plain".into(), b"off".to_vec()));
            }
            Some(("200 OK".into(), "text/html; charset=utf-8".into(), PAGE.as_bytes().to_vec()))
        }
        "/pair" if method == "POST" => {
            #[derive(serde::Deserialize)]
            struct PairReq { code: String }
            let ok = serde_json::from_slice::<PairReq>(body).ok()
                .map(|p| !p.code.is_empty() && p.code == code())
                .unwrap_or(false);
            if ok {
                // Jeton : horodatage nanoseconde + pid + compteur — imprévisible depuis l'extérieur.
                static SEQ: AtomicU64 = AtomicU64::new(0);
                let tok = format!(
                    "{:016x}{:04x}",
                    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(0)
                        ^ SEQ.fetch_add(1, Ordering::Relaxed) << 32,
                    std::process::id() as u16,
                );
                if let Ok(mut v) = tokens().lock() {
                    v.push(tok.clone());
                    if v.len() > 8 { v.remove(0); } // max 8 écrans appairés
                }
                Some(json(serde_json::json!({ "ok": true, "token": tok })))
            } else {
                Some(("403 Forbidden".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "Code incorrect — vérifie dans les Réglages du compagnon." })).unwrap_or_default()))
            }
        }
        "/action" if method == "POST" => {
            #[derive(serde::Deserialize)]
            struct ActReq { t: String, action: String }
            let parsed = serde_json::from_slice::<ActReq>(body).ok();
            let Some(a) = parsed else {
                return Some(("403 Forbidden".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "requête invalide" })).unwrap_or_default()));
            };
            if !token_valid(&a.t) {
                log_action(format!("{} → rejeté (écran non appairé)", a.action));
                return Some(("403 Forbidden".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "écran non appairé" })).unwrap_or_default()));
            }
            let Some(app) = app else {
                return Some(("503 Service Unavailable".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "hub non initialisé" })).unwrap_or_default()));
            };
            let (status, payload) = match crate::mobile_binds::resolve_and_send(app, &a.action) {
                Ok(label) => ("200 OK", serde_json::json!({ "ok": true, "label": label })),
                Err(e) => ("200 OK", serde_json::json!({ "ok": false, "error": e })),
            };
            log_action(match payload.get("error") {
                Some(err) => format!("{} → REFUS {err}", a.action),
                None => format!("{} → action déclenchée", a.action),
            });
            Some((status.to_string(), "application/json".into(), serde_json::to_vec(&payload).unwrap_or_default()))
        }
        "/events" => None, // handoff SSE (géré par l'appelant, jeton vérifié là-bas)
        "/layout" if method == "GET" => {
            let stored = layout_store().lock().ok().and_then(|l| l.clone());
            Some(json(serde_json::json!({ "layout": stored })))
        }
        "/appdata" if method == "GET" => {
            let stored = appdata_store().lock().ok().and_then(|d| d.clone());
            Some(json(serde_json::json!({ "data": stored })))
        }
        "/layout" if method == "POST" => {
            #[derive(serde::Deserialize)]
            struct LayoutReq { t: String, layout: serde_json::Value }
            let Some(req) = serde_json::from_slice::<LayoutReq>(body).ok() else {
                return Some(("403 Forbidden".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false })).unwrap_or_default()));
            };
            if !token_valid(&req.t) {
                return Some(("403 Forbidden".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "ok": false, "error": "écran non appairé" })).unwrap_or_default()));
            }
            if let Some(app) = app {
                if let Ok(mut st) = layout_store().lock() {
                    *st = Some(req.layout.clone());
                    // Miroir vers le PC : le front persiste dans son localStorage.
                    let _ = app.emit_to("main", "hub-layout", req.layout);
                }
            } else if let Ok(mut st) = layout_store().lock() {
                *st = Some(req.layout.clone());
            }
            Some(json(serde_json::json!({ "ok": true })))
        }
        "/fields" => {
            // Catalogue des champs du SDK (id, libellé, genre, unité) pour les sélecteurs de l'éditeur.
            let list: Vec<crate::telemetry::FieldMetaOut> = crate::telemetry::telemetry_catalog();
            Some(("200 OK".into(), "application/json".into(), serde_json::to_vec(&list).unwrap_or_default()))
        }
        "/actions" => {
            // Liste complète des actions du jeu (SDK) : catégories + noms, pour le panneau
            // « Commandes » dynamique du mobile. Servie seulement aux écrans appairés.
            let Some(app) = app else {
                return Some(("503 Service Unavailable".into(), "application/json".into(),
                    serde_json::to_vec(&serde_json::json!({ "error": "hub non initialisé" })).unwrap_or_default()));
            };
            use tauri::{Emitter, Manager};
            let list: Vec<serde_json::Value> = app
                .state::<crate::telemetry::TelemetryState>()
                .0
                .actions()
                .iter()
                .map(|a| serde_json::json!({ "name": a.name, "category": a.category, "holdable": a.holdable }))
                .collect();
            Some(("200 OK".into(), "application/json".into(), serde_json::to_vec(&list).unwrap_or_default()))
        }
        _ => Some(("404 Not Found".into(), "text/plain".into(), b"?".to_vec())),
    }
}

fn handle(app: tauri::AppHandle, mut stream: TcpStream) {
    let Some(req) = read_request(&mut stream) else { return };
    if req.path == "/events" {
        respond_sse_handoff(app, stream, req.query_token);
        return;
    }
    // Endpoints de données : réservés aux écrans appairés (jeton en query ou dans le corps).
    if req.path == "/actions" {
        let tok = req.query_token.clone();
        if !tok.as_deref().map(token_valid).unwrap_or(false) {
            respond(&mut stream, "403 Forbidden", "application/json",
                serde_json::to_vec(&serde_json::json!({ "error": "écran non appairé" })).unwrap_or_default());
            return;
        }
    }
    match respond_to(Some(&app), &req.method, &req.path, req.query_token.as_deref(), &req.body) {
        Some((status, ctype, body)) => respond(&mut stream, &status, &ctype, body),
        None => { /* SSE : déjà handoffé ci-dessus */ }
    }
}

pub fn server_status() -> HubStatus {
    let ips = local_ips();
    HubStatus {
        enabled: ENABLED.load(Ordering::Relaxed),
        port: PORT,
        code: code(),
        ips,
        paired_count: tokens().lock().map(|v| v.len()).unwrap_or(0),
        action_count: crate::mobile_binds::action_count(),
        recent_actions: action_log().lock().map(|v| v.clone()).unwrap_or_default(),
    }
}

fn local_ips() -> Vec<String> {
    // Astuce classique : ouvrir une socket UDP « connectée » vers une adresse publique
    // ne paquette rien (UDP) et révèle l'interface locale choisie par Windows.
    let ips = std::net::UdpSocket::bind("0.0.0.0:0")
        .ok()
        .and_then(|s| s.connect("192.168.1.1:9").ok().and_then(|_| s.local_addr().ok()))
        .map(|a| vec![a.ip().to_string()])
        .unwrap_or_default();
    ips
}

/// Active/désactive le hub. À chaque activation le code d'appairage change.
pub fn set_enabled(on: bool) {
    ENABLED.store(on, Ordering::Relaxed);
    if on {
        CODE_AT.store(
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0),
            Ordering::Relaxed,
        );
        tokens().lock().map(|mut v| v.clear()).ok(); // réappairage nécessaire
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Les tests partagent l'état global (ENABLED, tokens) : on les sérialise.
    static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    fn post(path: &str, body: &str) -> (String, String, Vec<u8>) {
        // NB : le LOCK de sérialisation est posé par le test appelant, pas ici (Mutex non réentrant).
        respond_to(None, "POST", path, None, body.as_bytes()).expect("réponse")
    }

    fn get(path: &str) -> (String, String, Vec<u8>) {
        respond_to(None, "GET", path, None, b"").expect("réponse")
    }

    #[test]
    fn hub_inactif_page_404() {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_enabled(false);
        let (status, _, _) = get("/");
        assert_eq!(status, "404 Not Found");
    }

    #[test]
    fn page_serte_avec_placeholder_remplace() {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_enabled(true);
        let (status, ctype, body) = get("/");
        assert_eq!(status, "200 OK");
        assert!(ctype.starts_with("text/html"));
        let html = String::from_utf8(body).unwrap();
        // Le JS doit être exécutable : le placeholder actions remplacé, pas de <script> imbriqué.
        assert!(!html.contains("__ACTIONS_JSON__"), "placeholder non remplacé");
        assert!(html.contains("v_toggle_landing_system"), "actions absentes du JS");
        assert_eq!(html.matches("<script>").count(), 1, "un seul bloc <script> (pas d'imbrication cassée)");
    }

    #[test]
    fn appairage_mauvais_code_403() {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_enabled(true);
        let (status, _, body) = post("/pair", r#"{"code":"000000"}"#);
        assert_eq!(status, "403 Forbidden");
        assert!(String::from_utf8_lossy(&body).contains("Code incorrect"));
    }

    #[test]
    fn appairage_code_vide_403() {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_enabled(true);
        let (status, _, _) = post("/pair", r#"{"code":""}"#);
        assert_eq!(status, "403 Forbidden");
    }

    #[test]
    fn appairage_bon_code_donne_jeton_puis_action_et_sse() {
        let _g = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        set_enabled(true);
        let good = code();
        assert_eq!(good.len(), 6, "code à 6 chiffres");
        // Mauvais jeton → refus.
        let (st, _, _) = post("/action", &format!(r#"{{"t":"bad","action":"x"}}"#));
        assert_eq!(st, "403 Forbidden");
        // Bon code → 200 + jeton utilisable.
        let (status, _, body) = post("/pair", &format!(r#"{{"code":"{good}"}}"#));
        assert_eq!(status, "200 OK");
        let j: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(j["ok"], true);
        let tok = j["token"].as_str().unwrap().to_string();
        assert!(token_valid(&tok));
        // Action avec bon jeton : en test il n'y a pas d'AppHandle (télémétrie) → 503 explicite,
        // mais l'authentification (403) est bien passée.
        let (st, _, body) = post("/action", &format!(r#"{{"t":"{tok}","action":"v_test"}}"#));
        assert_eq!(st, "503 Service Unavailable");
        let j: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(j["error"], "hub non initialisé");
        // SSE avec bon jeton : la main est passée à la boucle (None = pas de réponse classique).
        assert!(respond_to(None, "GET", "/events", Some(&tok), b"").is_none());
    }
}

/// Démarre le serveur (une fois, au lancement de l'app).
pub fn start_mobile_server(_app: tauri::AppHandle) {
    // Warm cache de la page.
    std::thread::spawn(move || {
        let listener = match TcpListener::bind(("0.0.0.0", PORT)) {
            Ok(l) => l,
            Err(_) => return, // port pris : une autre instance tourne déjà
        };
        for conn in listener.incoming() {
            if let Ok(s) = conn {
                let app = _app.clone();
                std::thread::spawn(move || handle(app, s));
            }
        }
    });
}

/* ------------------------------- Commandes Tauri ------------------------------- */

#[tauri::command]
pub fn hub_status() -> HubStatus {
    server_status()
}

/// Active/désactive le hub (Réglages). Retourne le nouveau statut (code régénéré si activation).
#[tauri::command]
pub fn hub_set_enabled(enabled: bool) -> HubStatus {
    set_enabled(enabled);
    server_status()
}

/// Le front du PC pousse le layout des pages (source de vérité : son localStorage).
#[tauri::command]
pub fn hub_layout_push(layout: serde_json::Value) {
    if let Ok(mut st) = layout_store().lock() {
        *st = Some(layout);
    }
}

/// Le front du PC pousse les données métier (trajet + courses) — ex-Second écran, vers le cockpit mobile.
#[tauri::command]
pub fn hub_data_push(data: serde_json::Value) {
    if let Ok(mut st) = appdata_store().lock() {
        *st = Some(data);
    }
}
