//! Diagnostic des raccourcis clavier globaux (HUD) : nombre de pressions reçues, et niveau de privilèges du jeu.
//!
//! Windows ne livre pas les raccourcis globaux à une application « normale » quand une application lancée
//! en administrateur a le focus : si Star Citizen (ou le lanceur RSI) est exécuté en admin, le Compagnon doit
//! l'être aussi pour recevoir ses raccourcis.

use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static LAST_MS: AtomicU64 = AtomicU64::new(0);
static COUNT: AtomicU32 = AtomicU32::new(0);
static POLL_COUNT: AtomicU32 = AtomicU32::new(0);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn record_hotkey(via_poll: bool) {
    LAST_MS.store(now_ms(), Ordering::Relaxed);
    if via_poll {
        POLL_COUNT.fetch_add(1, Ordering::Relaxed);
    } else {
        COUNT.fetch_add(1, Ordering::Relaxed);
    }
}

#[derive(serde::Serialize)]
pub struct HotkeyDiag {
    /// Appuis reçus par le raccourci système (RegisterHotKey)
    pub count: u32,
    /// Appuis détectés par lecture directe du clavier
    pub poll_count: u32,
    pub last_ago_ms: Option<u64>,
    pub game_running: bool,
    pub game_elevated: Option<bool>,
    pub self_elevated: Option<bool>,
}

#[tauri::command]
pub fn hotkey_diag() -> HotkeyDiag {
    let last = LAST_MS.load(Ordering::Relaxed);
    let pid = game_pid();
    HotkeyDiag {
        count: COUNT.load(Ordering::Relaxed),
        poll_count: POLL_COUNT.load(Ordering::Relaxed),
        last_ago_ms: if last == 0 { None } else { Some(now_ms().saturating_sub(last)) },
        game_running: pid.is_some(),
        game_elevated: pid.and_then(|p| is_elevated(Some(p))),
        self_elevated: is_elevated(None),
    }
}

#[cfg(windows)]
fn game_pid() -> Option<u32> {
    use std::os::windows::process::CommandExt;
    let out = std::process::Command::new("tasklist")
        .args(["/FI", "IMAGENAME eq StarCitizen.exe", "/FO", "CSV", "/NH"])
        .creation_flags(0x0800_0000)
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&out.stdout);
    let line = text.lines().find(|l| l.to_ascii_lowercase().contains("starcitizen.exe"))?;
    line.split(',').nth(1)?.trim().trim_matches('"').parse::<u32>().ok()
}

#[cfg(not(windows))]
fn game_pid() -> Option<u32> {
    None
}

/// `Some(true)` = élevé, `Some(false)` = non élevé, `None` = indéterminé.
/// Pour un autre processus : si on ne peut pas ouvrir son jeton alors qu'on peut ouvrir le processus, il est élevé.
#[cfg(windows)]
fn is_elevated(pid: Option<u32>) -> Option<bool> {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, OpenProcess, OpenProcessToken, PROCESS_QUERY_LIMITED_INFORMATION,
    };
    unsafe {
        let (process, owned): (HANDLE, bool) = match pid {
            Some(p) => {
                let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, p);
                if h.is_null() {
                    return None;
                }
                (h, true)
            }
            None => (GetCurrentProcess(), false),
        };
        let mut token: HANDLE = std::ptr::null_mut();
        let ok = OpenProcessToken(process, TOKEN_QUERY, &mut token);
        if owned {
            CloseHandle(process);
        }
        if ok == 0 {
            return if pid.is_some() { Some(true) } else { None };
        }
        let mut elevation = TOKEN_ELEVATION { TokenIsElevated: 0 };
        let mut returned = 0u32;
        let res = GetTokenInformation(
            token,
            TokenElevation,
            &mut elevation as *mut TOKEN_ELEVATION as *mut core::ffi::c_void,
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut returned,
        );
        CloseHandle(token);
        if res == 0 {
            None
        } else {
            Some(elevation.TokenIsElevated != 0)
        }
    }
}

#[cfg(not(windows))]
fn is_elevated(_pid: Option<u32>) -> Option<bool> {
    None
}

/// Relance le Compagnon avec les droits administrateur (invite Windows « Voulez-vous autoriser… »).
#[tauri::command]
pub fn relaunch_as_admin(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let wide = |s: &std::ffi::OsStr| -> Vec<u16> { s.encode_wide().chain(std::iter::once(0)).collect() };
        let verb = wide(std::ffi::OsStr::new("runas"));
        let file = wide(exe.as_os_str());
        // SAFETY : chaînes UTF-16 terminées par 0, valides pendant l'appel.
        let r = unsafe {
            ShellExecuteW(std::ptr::null_mut(), verb.as_ptr(), file.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL)
        };
        if (r as isize) > 32 {
            app.exit(0);
            Ok(())
        } else {
            Err("Le lancement en administrateur a été refusé ou annulé.".to_string())
        }
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Err("Disponible sous Windows uniquement.".to_string())
    }
}
