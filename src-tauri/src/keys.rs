/* Cockpit cliquable — Phase B : envoyer les touches du jeu (SendInput par scancodes).
   L'overlay n'est pas focusable : les touches partent vers la fenêtre au premier plan = Star Citizen. */

use std::thread::sleep;
use std::time::Duration;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    MapVirtualKeyA, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY,
    KEYEVENTF_KEYUP, KEYEVENTF_SCANCODE, MAPVK_VK_TO_VSC,
};

/// Nom de touche SC (« key », « np_5 », « minus »…) → code VK Windows.
fn vk_of(name: &str) -> Option<u32> {
    let k = name.trim().to_ascii_lowercase();
    Some(match k.as_str() {
        "space" => 0x20, "enter" => 0x0D, "np_enter" => 0x0D, "escape" => 0x1B, "tab" => 0x09,
        "backspace" => 0x08, "capslock" => 0x14,
        "lshift" => 0xA0, "rshift" => 0xA1, "lctrl" => 0xA2, "rctrl" => 0xA3, "lalt" => 0xA4, "ralt" => 0xA5,
        "left" => 0x25, "up" => 0x26, "right" => 0x27, "down" => 0x28,
        "insert" => 0x2D, "delete" => 0x2E, "home" => 0x24, "end" => 0x23, "pageup" => 0x21, "pagedown" => 0x22,
        "minus" => 0xBD, "equals" => 0xBB, "comma" => 0xBC, "period" => 0xBE, "slash" => 0xBF,
        "backslash" => 0xDC, "semicolon" => 0xBA, "apostrophe" => 0xDE, "bracketleft" => 0xDB, "bracketright" => 0xDD,
        "np_add" => 0x6B, "np_subtract" => 0x6D, "np_multiply" => 0x6A, "np_divide" => 0x6F, "np_decimal" => 0x6E,
        _ => {
            if let Some(rest) = k.strip_prefix("np_") {
                if rest.len() == 1 && rest.as_bytes()[0].is_ascii_digit() {
                    0x60 + (rest.as_bytes()[0] - b'0') as u32 // pavé numérique
                } else {
                    return None;
                }
            } else if let Some(rest) = k.strip_prefix('f') {
                // F1..F24
                match rest.parse::<u32>() {
                    Ok(n) if (1..=24).contains(&n) => 0x70 + n - 1,
                    _ => return None,
                }
            } else if k.len() == 1 {
                let c = k.as_bytes()[0];
                match c {
                    b'a'..=b'z' => 0x41 + (c - b'a') as u32,
                    b'0'..=b'9' => 0x30 + (c - b'0') as u32,
                    _ => return None,
                }
            } else {
                return None;
            }
        }
    })
}

/// Certaines touches sont « étendues » (préfixe E0) : flèches, Inser/Supr, Alt/Ctrl droits…
fn is_extended(vk: u32) -> bool {
    matches!(vk, 0x25..=0x28 | 0x21 | 0x22 | 0x23 | 0x24 | 0x2D | 0x2E | 0xA3 | 0xA5)
}

fn key_input(vk: u32, up: bool) -> INPUT {
    let scan = unsafe { MapVirtualKeyA(vk, MAPVK_VK_TO_VSC) };
    let mut flags = KEYEVENTF_SCANCODE;
    if up { flags |= KEYEVENTF_KEYUP; }
    if is_extended(vk) { flags |= KEYEVENTF_EXTENDEDKEY; }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT { wVk: 0, wScan: scan as u16, dwFlags: flags, time: 0, dwExtraInfo: 0 },
        },
    }
}

/// Envoie une séquence de touches : modificateurs enfoncés, touche pressée-relâchée, modificateurs relâchés.
/// Ex. « eject » → mods ["ralt"], key "y". Cœur réutilisé par la commande Tauri et par le hub mobile.
pub fn send_key_combo(mods: &[String], key: &str) -> Result<(), String> {
    let key_vk = vk_of(key).ok_or_else(|| format!("Touche inconnue : « {key} »"))?;
    let mut mod_vks: Vec<u32> = Vec::new();
    for m in mods {
        let m = m.trim().to_ascii_lowercase();
        if m.is_empty() || m == "kb1" { continue; }
        let vk = vk_of(&m).ok_or_else(|| format!("Modificateur inconnu : « {m} »"))?;
        if !mod_vks.contains(&vk) { mod_vks.push(vk); }
    }

    let mut down: Vec<INPUT> = Vec::new();
    let mut up: Vec<INPUT> = Vec::new();
    for vk in &mod_vks {
        down.push(key_input(*vk, false));
    }
    down.push(key_input(key_vk, false));
    up.push(key_input(key_vk, true));
    for vk in mod_vks.iter().rev() {
        up.push(key_input(*vk, true));
    }

    unsafe {
        let sent = SendInput(down.len() as u32, down.as_ptr(), std::mem::size_of::<INPUT>() as i32);
        if sent != down.len() as u32 {
            return Err("SendInput a refusé l'appui des touches (droits admin du jeu ?)".into());
        }
    }
    sleep(Duration::from_millis(30));
    unsafe {
        let sent = SendInput(up.len() as u32, up.as_ptr(), std::mem::size_of::<INPUT>() as i32);
        if sent != up.len() as u32 {
            return Err("SendInput a refusé le relâchement des touches".into());
        }
    }
    Ok(())
}

/// Commande Tauri : envoie la touche de l'action au jeu.
#[tauri::command]
pub fn keys_send(mods: Vec<String>, key: String) -> Result<(), String> {
    send_key_combo(&mods, &key)
}
