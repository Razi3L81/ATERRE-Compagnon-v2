//! Résolution action SC → touches côté Rust pour le hub mobile.
//! Le front (qui possède le catalogue fusionné perso+défaut) l'injecte via la commande
//! `hub_set_actions` ; le serveur HTTP n'a plus qu'à retrouver l'action et la déclencher
//! via la télémétrie du jeu (SDK), sans toucher au clavier.

use std::sync::Mutex;

#[derive(Clone, serde::Deserialize, serde::Serialize)]
pub struct HubAction {
    /// Identifiant d'action SC (ex. « v_toggle_landing_system »).
    pub action: String,
    /// Libellé affiché sur le bouton (ex. « Train »).
    pub label: String,
    /// Libellé de touche (ex. « N ») — purement indicatif pour l'affichage mobile.
    #[serde(default)]
    pub hint: String,
    /// Modificateurs (ex. [\"ralt\"]).
    #[serde(default)]
    pub mods: Vec<String>,
    /// Touche (ex. « y »).
    pub key: String,
}

static ACTIONS: Mutex<Vec<HubAction>> = Mutex::new(Vec::new());

/// Remplace le catalogue d'actions du hub (appelé par le front quand les binds changent).
pub fn set_actions(list: Vec<HubAction>) {
    if let Ok(mut a) = ACTIONS.lock() {
        *a = list;
    }
}

/// Nombre d'actions actuellement dans le catalogue (diagnostic).
pub fn action_count() -> usize {
    ACTIONS.lock().map(|a| a.len()).unwrap_or(0)
}

/// Résout une action et la déclenche **directement via la télémétrie du jeu** (SDK), sans touches clavier.
/// Avantage : les actions liées à des boutons joystick/manette (« js1_… », « button20 ») marchent aussi,
/// et le jeu peut refuser proprement (menu ouvert, RateLimited…) avec un retour clair.
pub fn resolve_and_send(app: &tauri::AppHandle, action: &str) -> Result<String, String> {
    // Libellé du catalogue poussé par le front si connu (boutons FR), sinon le nom d'action du jeu.
    let label = ACTIONS
        .lock()
        .ok()
        .and_then(|l| l.iter().find(|a| a.action == action).map(|a| a.label.clone()))
        .unwrap_or_else(|| action.to_string());
    crate::telemetry::trigger_blocking(app, action)?;
    Ok(label)
}

/// Commande Tauri : le front pousse son catalogue fusionné (perso prioritaire).
#[tauri::command]
pub fn hub_set_actions(actions: Vec<HubAction>) {
    set_actions(actions);
}
