//! Résolution action SC → touches côté Rust pour le hub mobile.
//! Le front (qui possède le catalogue fusionné perso+défaut) l'injecte via la commande
//! `hub_set_actions` ; le serveur HTTP n'a plus qu'à retrouver la touche et l'envoyer.

use crate::keys::send_key_combo;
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

/// Résout une action et envoie ses touches au jeu. Retourne le libellé pour le retour visuel.
pub fn resolve_and_send(action: &str) -> Result<String, String> {
    let list = ACTIONS.lock().map_err(|_| "catalogue verrouillé".to_string())?;
    let a = list
        .iter()
        .find(|a| a.action == action)
        .ok_or_else(|| format!("action « {action} » absente du catalogue du hub"))?;
    send_key_combo(&a.mods, &a.key)?;
    Ok(a.label.clone())
}

/// Commande Tauri : le front pousse son catalogue fusionné (perso prioritaire).
#[tauri::command]
pub fn hub_set_actions(actions: Vec<HubAction>) {
    set_actions(actions);
}
