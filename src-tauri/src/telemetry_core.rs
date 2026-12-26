//! Cœur de la télémétrie du jeu (sans dépendance à Tauri, pour pouvoir le tester seul).
//!
//! Utilise les crates officielles du Star Citizen SDK (schéma `sc.game.telemetry.v1`).
//! Les données restent sur l'ordinateur du joueur : ce module ne les envoie nulle part.
//! Une action de jeu n'est déclenchée que par un appel explicite à `trigger` (clic du joueur).

use std::collections::BTreeMap;
use std::sync::{Mutex, PoisonError};
use sc_field_catalog::{format as fmt_value, Kind, Surface, Value as FieldValue, NO_DATA, FIELDS};
use sc_telemetry_client::{
    stream, trigger_game_action, ConnectionStatus, Dial, GameTask, Passphrase, Receivers,
};
use sc_telemetry_proto::v1::{GameState, TriggerGameActionStatus};
use serde::Serialize;

/// Nom court du type d'une valeur (repris côté interface pour choisir le rendu des widgets).
pub fn kind_str(k: Kind) -> &'static str {
    match k {
        Kind::Scalar => "scalar",
        Kind::Ratio01 => "ratio",
        Kind::Gauge => "gauge",
        Kind::Enum => "enum",
        Kind::Bool => "bool",
        Kind::Count => "count",
    }
}

struct Session {
    task: GameTask,
    rx: Receivers,
}

#[derive(Default)]
pub struct TelemetryCore {
    session: Mutex<Option<Session>>,
}

#[derive(Serialize, Default, Clone, Debug)]
pub struct ContractOut {
    pub title: String,
    pub giver: String,
    pub objective: Option<String>,
    pub done: u32,
    pub total: u32,
    pub ends_at_ms: Option<i64>,
}

#[derive(Serialize, Default, Debug, Clone)]
pub struct Snapshot {
    /// disconnected | connecting | connected | unauthenticated
    pub status: String,
    pub error: Option<String>,
    /// front_end | loading | in_game (absent tant qu'aucune trame n'est reçue)
    pub game_state: Option<String>,
    pub game_mode: Option<String>,
    pub menu_open: bool,
    /// Nom du shard (serveur de jeu) tel qu'affiché par le SDK — vide tant que le jeu n'a pas de shard.
    pub shard_name: Option<String>,
    /// Identifiant technique du shard.
    pub shard_id: Option<String>,
    /// Valeurs déjà formatées pour l'affichage, indexées par identifiant de champ.
    pub fields: BTreeMap<String, String>,
    /// Valeurs numériques et textuelles complètes (HUD 2.0 : jauges, témoins…), indexées par identifiant.
    pub values: BTreeMap<String, TelValueOut>,
    pub contract: Option<ContractOut>,
    pub action_count: usize,
}

/// Une valeur lue dans la trame, avec tout ce qu'il faut pour la dessiner :
/// texte formaté, nombre, fraction de jauge, état on/off, seuils d'alerte.
#[derive(Serialize, Default, Clone, Debug)]
pub struct TelValueOut {
    pub label: String,
    /// scalar | ratio | gauge | enum | bool | count
    pub kind: String,
    pub unit: Option<String>,
    /// Texte déjà formaté (unité comprise) pour un affichage direct.
    pub text: String,
    /// Valeur numérique (transformée : km/h, %, …), si la valeur est un nombre.
    pub num: Option<f64>,
    /// Plafond d'une jauge (même échelle que `num`).
    pub max: Option<f64>,
    /// Fraction 0..1 pour remplir une jauge ou une barre.
    pub frac: Option<f64>,
    /// État on/off (booléens et réglages du vaisseau).
    pub on: Option<bool>,
    /// Vrai quand le réglage existe pas sur ce vaisseau (N/I) : le widget l'affiche grisé.
    pub na: bool,
    /// Nom de l'état pour un champ symbolique (ex. « EVA », « ON_FOOT »).
    pub name: Option<String>,
    /// Seuils [alerte, danger, critique] quand la valeur baisse (santé, boucliers…).
    pub low: [Option<f64>; 3],
    /// Seuils [alerte, danger, critique] quand la valeur monte (température, force G…).
    pub high: [Option<f64>; 3],
}

#[derive(Serialize, Clone, Debug)]
pub struct ActionInfo {
    pub name: String,
    pub category: String,
    pub holdable: bool,
}

impl TelemetryCore {
    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Session>> {
        self.session.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Démarre (ou redémarre) la connexion. À appeler depuis un contexte tokio.
    pub fn connect(&self, addr: &str, passphrase: Passphrase, after_rejection: bool) {
        let mut guard = self.lock();
        if let Some(old) = guard.take() {
            old.task.abort();
        }
        let (senders, rx) = stream::channels();
        let task = stream::spawn(
            Dial {
                addr: addr.to_owned(),
                passphrase: Some(passphrase),
                after_rejection,
                fast_until: None,
            },
            senders,
        );
        *guard = Some(Session { task, rx });
    }

    pub fn disconnect(&self) {
        if let Some(old) = self.lock().take() {
            old.task.abort();
        }
    }

    pub fn snapshot(&self) -> Snapshot {
        let guard = self.lock();
        let Some(s) = guard.as_ref() else {
            return Snapshot {
                status: "disconnected".into(),
                ..Default::default()
            };
        };

        let mut out = Snapshot::default();
        match &*s.rx.status.borrow() {
            ConnectionStatus::Connecting => out.status = "connecting".into(),
            ConnectionStatus::Connected => out.status = "connected".into(),
            ConnectionStatus::Unauthenticated => out.status = "unauthenticated".into(),
            ConnectionStatus::Disconnected { last_error } => {
                out.status = "disconnected".into();
                out.error = last_error.clone();
            }
            _ => out.status = "disconnected".into(),
        }

        if let Some(frame) = s.rx.frames.borrow().as_ref() {
            if let Some(game) = frame.game.as_ref() {
                out.game_state = GameState::try_from(game.state).ok().and_then(|g| match g {
                    GameState::FrontEnd => Some("front_end".to_string()),
                    GameState::Loading => Some("loading".to_string()),
                    GameState::InGame => Some("in_game".to_string()),
                    _ => None,
                });
                if !game.game_mode.is_empty() {
                    out.game_mode = Some(game.game_mode.clone());
                }
                out.menu_open = game.menu_open;
                // Le nom du shard est hors catalogue (champs 10/11 de GameDebugInfo) : lecture directe.
                if let Some(debug) = game.debug.as_ref() {
                    let name = debug.shard_name.as_deref().map(str::trim).unwrap_or("");
                    if !name.is_empty() {
                        out.shard_name = Some(name.to_string());
                    }
                    let id = debug.shard_id.as_deref().map(str::trim).unwrap_or("");
                    if !id.is_empty() {
                        out.shard_id = Some(id.to_string());
                    }
                }
            }
            for def in FIELDS.iter() {
                let Some(value) = def.read(frame) else { continue };
                let text = fmt_value(def, value, Surface::Title);
                if text == NO_DATA || text.is_empty() {
                    continue;
                }
                out.fields.insert(def.id.to_string(), text.clone());
                let m = def.transform.map_or(1.0, |t| t.multiply);
                let mut v = TelValueOut {
                    label: def.label.to_string(),
                    kind: kind_str(def.kind).to_string(),
                    unit: def.unit.map(|u| u.to_string()),
                    text,
                    low: [def.low.warning, def.low.danger, def.low.critical],
                    high: [def.high.warning, def.high.danger, def.high.critical],
                    ..Default::default()
                };
                match value {
                    FieldValue::F32(x) => {
                        v.num = Some(f64::from(x) * m);
                        if def.kind == Kind::Ratio01 {
                            v.frac = Some(f64::from(x));
                        }
                    }
                    FieldValue::Gauge { current, max } => {
                        v.num = Some(f64::from(current) * m);
                        v.max = Some(f64::from(max) * m);
                        if max > 0.0 {
                            v.frac = Some(f64::from(current) / f64::from(max));
                        }
                    }
                    FieldValue::Bool(b) => v.on = Some(b),
                    FieldValue::Availability { enabled, active } => {
                        v.on = Some(active);
                        v.na = !enabled;
                    }
                    FieldValue::Enum { .. } => v.name = Some(v.text.clone()),
                    FieldValue::I32(x) => v.num = Some(f64::from(x) * m),
                    FieldValue::I64(x) => v.num = Some(x as f64 * m),
                    FieldValue::U32(x) => v.num = Some(f64::from(x) * m),
                    FieldValue::Str(_) => {}
                }
                out.values.insert(def.id.to_string(), v);
            }
        }

        if let Some(tracked) = s.rx.contract.borrow().current() {
            if let Some(d) = tracked.details.as_ref() {
                out.contract = Some(ContractOut {
                    title: d.title.clone(),
                    giver: d.giver_name.clone(),
                    objective: d.current_objective.as_ref().map(|o| o.text.clone()),
                    done: d.objectives_completed,
                    total: d.objectives_total,
                    ends_at_ms: d.ends_at_unix_ms,
                });
            }
        }

        out.action_count = s.rx.actions.borrow().as_ref().map_or(0, |a| a.len());
        out
    }

    pub fn actions(&self) -> Vec<ActionInfo> {
        let guard = self.lock();
        let Some(s) = guard.as_ref() else {
            return Vec::new();
        };
        let list = s.rx.actions.borrow();
        list.as_ref()
            .map(|a| {
                a.iter()
                    .map(|x| ActionInfo {
                        name: x.action_name.clone(),
                        category: x.category.clone(),
                        holdable: x.holdable,
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    /// Déclenche UNE action de jeu, demandée explicitement par le joueur (clic ou raccourci choisi par lui).
    pub async fn trigger(
        &self,
        action: &str,
        hold_ms: Option<u32>,
    ) -> Result<&'static str, String> {
        let link = {
            let guard = self.lock();
            let s = guard.as_ref().ok_or("Pas de connexion au jeu.")?;
            let l = s.rx.channel.borrow().clone();
            l.ok_or("Pas de session active avec le jeu.")?
        };
        let status = trigger_game_action(&link, action, hold_ms)
            .await
            .map_err(|e| e.to_string())?;
        Ok(match status {
            TriggerGameActionStatus::Ok => "ok",
            TriggerGameActionStatus::UnknownAction => "action inconnue",
            TriggerGameActionStatus::MapInactive => {
                "action indisponible (carte de touches inactive)"
            }
            TriggerGameActionStatus::RateLimited => "trop rapide : réessaie dans un instant",
            TriggerGameActionStatus::Failed => "échec dans le jeu",
            TriggerGameActionStatus::HoldNotAllowed => "cette action ne peut pas être maintenue",
            TriggerGameActionStatus::Filtered => "bloquée par le jeu (menu, cinématique…)",
            _ => "réponse inconnue",
        })
    }
}
