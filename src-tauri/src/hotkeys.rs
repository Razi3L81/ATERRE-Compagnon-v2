//! Détection des raccourcis par lecture de l'état du clavier (GetAsyncKeyState), en complément des raccourcis
//! système (RegisterHotKey). Utile quand le jeu au premier plan empêche Windows de livrer le raccourci.
//! Aucune touche n'est enregistrée ni stockée : on teste seulement si la combinaison choisie est enfoncée.

#[derive(Clone, Copy, Debug)]
pub struct Combo {
    pub ctrl: bool,
    pub alt: bool,
    pub shift: bool,
    pub win: bool,
    pub vk: u16,
}

pub fn vk_from_name(n: &str) -> Option<u16> {
    let u = n.to_ascii_uppercase();
    if u.len() == 1 {
        let ch = u.as_bytes()[0];
        if ch.is_ascii_uppercase() || ch.is_ascii_digit() {
            return Some(ch as u16);
        }
    }
    if let Some(rest) = u.strip_prefix("NUMPAD") {
        if let Ok(k) = rest.parse::<u16>() {
            if k <= 9 {
                return Some(0x60 + k);
            }
        }
    }
    if let Some(rest) = u.strip_prefix('F') {
        if let Ok(k) = rest.parse::<u16>() {
            if (1..=24).contains(&k) {
                return Some(0x6F + k); // F1 = 0x70
            }
        }
    }
    match u.as_str() {
        "SPACE" => Some(0x20),
        "ESCAPE" | "ESC" => Some(0x1B),
        "ENTER" | "RETURN" => Some(0x0D),
        "TAB" => Some(0x09),
        "BACKSPACE" => Some(0x08),
        "ARROWLEFT" | "LEFT" => Some(0x25),
        "ARROWUP" | "UP" => Some(0x26),
        "ARROWRIGHT" | "RIGHT" => Some(0x27),
        "ARROWDOWN" | "DOWN" => Some(0x28),
        "HOME" => Some(0x24),
        "END" => Some(0x23),
        "PAGEUP" => Some(0x21),
        "PAGEDOWN" => Some(0x22),
        "INSERT" => Some(0x2D),
        _ => None,
    }
}

pub fn parse_combo(s: &str) -> Option<Combo> {
    let mut c = Combo { ctrl: false, alt: false, shift: false, win: false, vk: 0 };
    for part in s.split('+') {
        let p = part.trim();
        match p.to_ascii_lowercase().as_str() {
            "ctrl" | "control" => c.ctrl = true,
            "alt" => c.alt = true,
            "shift" => c.shift = true,
            "super" | "win" | "meta" | "cmd" => c.win = true,
            _ => c.vk = vk_from_name(p)?,
        }
    }
    if c.vk == 0 { None } else { Some(c) }
}

/// Touche seule enfoncée ? (utilisée par le détecteur de mobiglas)
#[cfg(windows)]
pub fn vk_down(vk: u16) -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
    unsafe { (GetAsyncKeyState(vk as i32) as u16 & 0x8000) != 0 }
}

#[cfg(not(windows))]
pub fn vk_down(_vk: u16) -> bool {
    false
}

#[cfg(windows)]
pub fn combo_pressed(c: &Combo) -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
    };
    // SAFETY : simple lecture de l'état du clavier.
    unsafe {
        let down = |vk: u16| (GetAsyncKeyState(vk as i32) as u16 & 0x8000) != 0;
        down(c.vk)
            && down(VK_CONTROL) == c.ctrl
            && down(VK_MENU) == c.alt
            && down(VK_SHIFT) == c.shift
            && (down(VK_LWIN) || down(VK_RWIN)) == c.win
    }
}

#[cfg(not(windows))]
pub fn combo_pressed(_c: &Combo) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_combos() {
        let c = parse_combo("Alt+Shift+A").unwrap();
        assert!(c.alt && c.shift && !c.ctrl && !c.win && c.vk == b'A' as u16);
        let f = parse_combo("F9").unwrap();
        assert!(!f.alt && f.vk == 0x78);
        assert_eq!(parse_combo("Ctrl+F12").unwrap().vk, 0x7B);
        assert_eq!(parse_combo("Ctrl+Alt+Numpad3").unwrap().vk, 0x63);
        assert_eq!(parse_combo("Super+Space").unwrap().vk, 0x20);
        assert!(parse_combo("Alt+Shift").is_none());
        assert!(parse_combo("Alt+Banane").is_none());
    }
}
