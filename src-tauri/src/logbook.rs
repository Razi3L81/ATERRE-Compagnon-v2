//! Journal de bord : sessions, vaisseaux pilotés, missions, blueprints, achats/ventes,
//! pertes, sauts quantum et kills PvP, reconstruits depuis `game.log` du canal choisi
//! (fichier courant + `logbackups/`).
//!
//! Les règles de parsing sont la transcription fidèle de celles de Citizen Telemetry
//! (logbook.rs + missions.rs), avec en plus le suivi des kills PvP (« Actor Death »),
//! que CT ne gère pas. Aucune donnée personnelle n'est retenue : ni ids, ni adresses,
//! ni matériel — seulement ce que le journal montre (heures, vaisseaux, missions, aUEC).

use regex_lite::Regex;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::LazyLock;

/// Jusqu'à combien de sauvegardes anciennes (logbackups) relire.
const MAX_BACKUPS: usize = 400;
const ZERO_GUID: &str = "00000000-0000-0000-0000-000000000000";
/// Une notification dont le texte continue sur les lignes suivantes est abandonnée au-delà.
const MAX_NOTIFICATION_LINES: usize = 12;
const NOTIFICATION_START: &str = "<SHUDEvent_OnNotification> Added notification \"";
const DROPPED: &str = "interrupted";

/// `GUID` dans un motif désigne un id de mission.
macro_rules! patterns {
    ($($name:ident = $pattern:expr;)*) => {$(
        static $name: LazyLock<Regex> = LazyLock::new(|| {
            let guid = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
            Regex::new(&$pattern.replace("GUID", guid)).expect("motif valide")
        });
    )*};
}

patterns! {
    BRANCH = r"Executable: .*[\\/](LIVE|PTU|EPTU|TECH-PREVIEW)[\\/]Bin64[\\/]";
    ENVIRONMENT = r#"] Environment: [^,"]*(LIVE|PTU|PUB|EPTU|TECH-PREVIEW)"#;
    VERSION = r"FileVersion: (\d+\.\d+\.\d+)";
    RELEASE = r"<Vehicle Control Flow> .*?releasing control token for '([^']+)' \[(\d+)\]";
    DESTROYED = concat!(
        r"<Vehicle Destroyed> Vehicle '.*' \[(?P<entity>\d+)\] class '(?P<ship>[^']+)' ",
        r"\(owner player \[(?P<owner>\d*)\], driver \[(?P<driver>[^\]]*)\]\) destroyed: ",
        r"reason \[(?P<reason>[^\]]*)\] level \[\d+\] -> \[(?P<level>\d+)\]",
    );
    CHARACTER = r"geid (?P<geid>\d+)";
    QUIT = r"reason=(?P<reason>[^,]+)";
    GAMERULES = r#"gamerules="(?P<rules>[^"]*)""#;
    ACCEPT = r"SendCommsNotification (?P<tags>\S+) - \[[^\]]*\] - Mission: \[(?P<id>GUID)\]";
    MARKER = concat!(
        r"<CLocalMissionPhaseMarker::CreateMarker> .*?missionId \[(?P<id>GUID)\], generator name \[(?P<generator>[^\]]*)\], ",
        r"contract \[(?P<contract>[^\]]*)\], contractDefinitionId\[(?P<definition>GUID)\], objectiveId \[(?P<objective>[^\]]*)\]",
    );
    MARKER_ZONE = r" zoneHostId \[(?P<zone>\d+)\]";
    PLANET = r"> Planet '(?P<name>[A-Za-z]+\d[a-z]?)' \(entity (?P<zone>\d+)\)";
    NOTIFICATION = concat!(
        r#"(?s)Added notification "(?P<text>.*?)" \[\d+\] to queue\..*?MissionId: \[(?P<id>GUID)\], "#,
        r"ObjectiveId: \[(?P<objective>[^\]]*)\]",
    );
    UPSERTED = concat!(
        r"<ObjectiveUpserted> .*?mission_id (?P<id>GUID) - objective_id (?P<objective>\S+) - ",
        r"state MISSION_OBJECTIVE_STATE_(?P<state>[A-Z_]+) - created \d+ - flags=(?P<flags>\S*)",
    );
    OBJECTIVE_COMPLETE = concat!(
        r"<ObjectiveComplete> .*?mission_id (?P<id>GUID) - objective_id (?P<objective>\S+) - ",
        r"state MISSION_OBJECTIVE_STATE_(?P<state>[A-Z_]+)",
    );
    ACTIVE_OBJECTIVE = concat!(
        r"<CMissionLogEntry::UpdateActiveObjective> Objective updated id=(?P<objective>[^,\s]+), ",
        r"flags=(?P<flags>\S*), hidden=\d, hiddenInUI=(?P<hidden>\d), .*?\[Text=(?P<text>.*?)\] \[Team_",
    );
    MISSION_ENDED = r"<MissionEnded> .*?mission_id (?P<id>GUID) - mission_state MISSION_STATE_(?P<state>[A-Z_]+)";
    END_MISSION = r"<EndMission> .*?MissionId\[(?P<id>GUID)\] .*?CompletionType\[(?P<type>\w+)\] Reason\[(?P<reason>[^\]]*)\]";
    DATABANK_ADD = r"<CObjectiveMarkerComponent::AddToPlayerDataBank> .*?missionId\[(?P<id>GUID)\]";
    KILL = r"CActor::Kill: '(?P<victim>[^']*)' \[(?P<vid>[^\]]*)\](?P<rest>.*)$";
    KILLER = r"killer '(?P<killer>[^']*)' \[(?P<kg>\d*)\]";
    CHAR_NAME = r"name (?P<name>\S+) - state STATE_CURRENT";
    TAGS = r"<[^>]*>";
}

/// `<2030-01-01T10:00:00.000Z>` en tête de ligne : l'heure, et ce qui suit.
fn timestamp(line: &str) -> Option<(&str, &str)> {
    let (time, rest) = line.strip_prefix('<')?.split_once('>')?;
    let (day, hour) = (time.get(..11)?, time.get(11..)?.strip_suffix('Z')?);
    let digits = day.bytes().zip(*b"0000-00-00T").all(|(byte, like)| if like == b'0' { byte.is_ascii_digit() } else { byte == like });
    let clock = !hour.is_empty() && hour.bytes().all(|byte| byte.is_ascii_digit() || byte == b':' || byte == b'.');
    (digits && clock).then_some((time, rest))
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// '  Va sur Yela\n: ' → 'Va sur Yela' : le jeu termine ses notifications par ': '.
fn clean_text(text: &str) -> String {
    let stripped = TAGS.replace_all(text, "");
    one_line(&stripped).trim_end_matches([':', ' ']).to_owned()
}

/// 'Received Blueprint: ParaMed Refill: ' → 'ParaMed Refill'. En anglais uniquement (le log est anglais).
fn blueprint_name(text: &str) -> Option<String> {
    let (label, name) = text.split_once(':')?;
    let name = clean_text(name);
    (one_line(label).eq_ignore_ascii_case("received blueprint") && !name.is_empty()).then_some(name)
}

fn plain_objective_text(text: &str) -> Option<String> {
    let text = text.trim();
    let plain = !text.is_empty() && !text.ends_with(':') && !text.contains(['~', '%']) && !text.starts_with('<');
    plain.then(|| clean_text(text))
}

/// La plus courte des étiquettes qui commencent ainsi, sans le préfixe.
fn tag_value(tags: &str, prefix: &str) -> Option<String> {
    let values = tags.split(',').filter_map(|tag| tag.trim_start_matches('+').strip_prefix(prefix));
    values.filter(|value| !value.is_empty()).min_by_key(|value| value.chars().count()).map(str::to_owned)
}

fn fill(field: &mut Option<String>, value: Option<&str>) {
    if field.as_ref().is_none_or(String::is_empty) && value.is_some() {
        *field = value.map(str::to_owned);
    }
}

/// `shopName[(Levski)] client_price[(7750)]` → {"shopName": "Levski", "client_price": "7750"}.
fn bracket_values(body: &str) -> HashMap<&str, String> {
    let mut out = HashMap::new();
    let bytes = body.as_bytes();
    let mut i = 0;
    while let Some(open) = body[i..].find('[') {
        let key_start = body[i..i + open].rfind(|c: char| !(c.is_ascii_alphanumeric() || c == '_')).map(|p| i + p + 1).unwrap_or(i);
        let key = &body[key_start..i + open];
        let Some(close_rel) = body[i + open..].find(']') else { break };
        let close = i + open + close_rel;
        let mut value = body[i + open + 1..close].to_owned();
        if value.starts_with('(') && value.ends_with(')') {
            value = value[1..value.len() - 1].to_owned();
        }
        if !key.is_empty() {
            out.insert(key, value);
        }
        i = close + 1;
        if i >= bytes.len() { break }
    }
    out
}

// --- missions -----------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq)]
enum ObjState { Active, Completed, Failed, Withdrawn }

#[derive(Debug)]
struct Objective {
    id: String,
    text: Option<String>,
    state: ObjState,
    hidden: bool,
    announced: bool,
}

#[derive(Debug)]
pub struct Mission {
    id: String,
    pub title: Option<String>,
    contract: Option<String>,
    generator: Option<String>,
    kind: Option<String>,
    organization: Option<String>,
    world: Option<String>,
    /// "active", ou comment elle s'est terminée. "interrupted" : partie sans explication.
    pub state: &'static str,
    pub accepted_at: Option<String>,
    pub ended_at: Option<String>,
    accepted: bool,
    announced: bool,
    /// Comment le jeu la dit finie, et pourquoi : 'Complete', 'Mission Ended'.
    pub ending: Option<(String, String)>,
    objectives: Vec<Objective>,
}

struct Pending {
    text: String,
    lines: usize,
    time: Option<String>,
}

/// Un blueprint que le jeu dit reçu ; la ligne ne nomme pas la mission.
struct Blueprint { name: String, at: String }

/// Reconstruit les missions et les blueprints de Game.log, nourri dans l'ordre.
#[derive(Default)]
struct MissionTracker {
    missions: Vec<Mission>,
    owners: HashMap<String, String>,
    /// Les planètes et lunes, par le numéro que chaque serveur leur donne.
    worlds: HashMap<String, String>,
    closed: bool,
    blueprints: Vec<Blueprint>,
    shared: Option<String>,
    pending: Option<Pending>,
}

impl MissionTracker {
    fn mission(&mut self, id: &str) -> &mut Mission {
        let index = self.missions.iter().position(|m| m.id == id).unwrap_or_else(|| {
            self.missions.push(Mission {
                id: id.into(), title: None, contract: None, generator: None, kind: None,
                organization: None, world: None, state: "active", accepted_at: None,
                ended_at: None, accepted: false, announced: false, ending: None, objectives: vec![],
            });
            self.missions.len() - 1
        });
        let mission = &mut self.missions[index];
        if mission.state == DROPPED {
            mission.state = "active"; // le jeu en reparle
        }
        mission
    }

    /// Le joueur entre dans l'univers, peut-être après le menu : le jeu redit les missions
    /// qu'il garde encore, et ne dit rien de celles qu'il a perdues.
    fn enter_universe(&mut self, time: Option<&str>) {
        for mission in self.missions.iter_mut().filter(|m| m.state == "active") {
            mission.state = DROPPED;
            fill(&mut mission.ended_at, time);
        }
    }

    fn objective(&mut self, mission: &str, id: &str) -> &mut Objective {
        if !self.mission(mission).objectives.iter().any(|o| o.id == id) {
            self.owners.insert(id.into(), mission.into());
            let new = Objective { id: id.into(), text: None, state: ObjState::Active, hidden: false, announced: false };
            self.mission(mission).objectives.push(new);
        }
        let m = self.missions.iter().position(|m| m.id == mission).expect("la mission existe");
        self.missions[m].objectives.iter_mut().find(|o| o.id == id).expect("vient d'être ajoutée")
    }

    fn objective_state(&mut self, mission: &str, id: &str, state: &str, flags: Option<&str>) {
        // Les objectifs phase_… sont la phase globale de la mission, jamais montrés.
        if mission == ZERO_GUID || id.starts_with("phase_") {
            return;
        }
        let objective = self.objective(mission, id);
        objective.state = match state {
            "INPROGRESS" => ObjState::Active,
            "COMPLETED" => ObjState::Completed,
            "FAILED" => ObjState::Failed,
            "WITHDRAWN" => ObjState::Withdrawn,
            _ => objective.state,
        };
        if let Some(flags) = flags {
            objective.hidden = flags.split('|').any(|flag| matches!(flag, "Hidden" | "HiddenInUI"));
        }
    }

    fn feed(&mut self, line: &str) {
        let (time, body) = timestamp(line).map_or((None, line), |(time, rest)| (Some(time), rest.strip_prefix(' ').unwrap_or(rest)));
        if let Some(mut pending) = self.pending.take() {
            pending.text.push('\n');
            pending.text.push_str(body);
            pending.lines += 1;
            if !self.notification(&pending.text, pending.time.as_deref()) && pending.lines < MAX_NOTIFICATION_LINES {
                self.pending = Some(pending);
            }
        } else if body.contains(NOTIFICATION_START) {
            if !self.notification(body, time) {
                self.pending = Some(Pending { text: body.into(), lines: 1, time: time.map(str::to_owned) });
            }
        } else if body.contains('<') || body.contains("SendCommsNotification ") {
            self.event(body, time);
        }
    }

    fn event(&mut self, body: &str, time: Option<&str>) {
        if body.contains("<CObjectiveMarkerComponent::AddToPlayerDataBank>") {
            if let Some(found) = DATABANK_ADD.captures(body).filter(|f| &f["id"] != ZERO_GUID) {
                self.mission(&found["id"]);
            }
        } else if body.contains("<ObjectiveUpserted>") {
            if let Some(found) = UPSERTED.captures(body) {
                self.objective_state(&found["id"], &found["objective"], &found["state"], Some(&found["flags"]));
            }
        } else if body.contains("<CMissionLogEntry::UpdateActiveObjective>") {
            if let Some(found) = ACTIVE_OBJECTIVE.captures(body) {
                // Cette ligne ne porte pas d'id de mission : seuls les objectifs déjà vus sont mis à jour.
                let Some(mission_id) = self.owners.get(&found["objective"]).cloned() else { return };
                let dropped = self.missions.iter().find(|m| m.id == mission_id).is_some_and(|m| m.state == DROPPED);
                if dropped { return }
                let objective = self.objective(&mission_id, &found["objective"]);
                objective.hidden = &found["hidden"] == "1" || found["flags"].split('|').any(|f| f == "Hidden");
                if objective.text.is_none() {
                    objective.text = plain_objective_text(&found["text"]);
                }
            }
        } else if body.contains("<ObjectiveComplete>") {
            if let Some(found) = OBJECTIVE_COMPLETE.captures(body) {
                self.objective_state(&found["id"], &found["objective"], &found["state"], None);
            }
        } else if body.contains("SendCommsNotification ") && body.contains("MissionAccept") {
            if let Some(found) = ACCEPT.captures(body) {
                let mission = self.mission(&found["id"]);
                fill(&mut mission.kind, tag_value(&found["tags"], "Missions.MissionType.").as_deref());
                fill(&mut mission.organization, tag_value(&found["tags"], "Missions.Organization.").as_deref());
                if let Some((kind, _)) = mission.kind.as_deref().and_then(|kind| kind.split_once('.')) {
                    mission.kind = Some(kind.into());
                }
                fill(&mut mission.accepted_at, time);
                mission.accepted = true;
            }
        } else if body.contains("<CLocalMissionPhaseMarker::CreateMarker>") {
            if let Some(found) = MARKER.captures(body) {
                let world = MARKER_ZONE.captures(body).and_then(|z| self.worlds.get(&z["zone"]).cloned());
                let mission = self.mission(&found["id"]);
                mission.world = world.or(mission.world.take());
                if !found["contract"].is_empty() {
                    mission.contract = Some(found["contract"].into());
                }
                fill(&mut mission.generator, Some(&found["generator"]).filter(|n| !n.is_empty()));
                fill(&mut mission.accepted_at, time);
                mission.accepted = true;
            }
        } else if body.contains("<MissionEnded>") {
            if let Some(found) = MISSION_ENDED.captures(body) {
                let mission = self.mission(&found["id"]);
                let precise = matches!(mission.state, "completed" | "failed" | "abandoned");
                match &found["state"] {
                    "COMPLETED" if !precise => { mission.state = "completed"; fill(&mut mission.ended_at, time); }
                    "FAILED" if !precise => { mission.state = "failed"; fill(&mut mission.ended_at, time); }
                    _ if !matches!(mission.state, "completed" | "failed" | "abandoned") => {
                        mission.state = "ended";
                        fill(&mut mission.ended_at, time);
                    }
                    _ => {}
                }
            }
        } else if body.contains("<EndMission>") {
            if let Some(found) = END_MISSION.captures(body) {
                // La fin la plus précise ; MissionEnded vient avant ou après.
                let state = match &found["type"] {
                    "Complete" => "completed",
                    "Fail" => "failed",
                    "Abandon" => "abandoned",
                    _ => "ended",
                };
                let mission = self.mission(&found["id"]);
                let already = matches!(mission.state, "completed" | "failed" | "abandoned");
                if !already || state != "ended" {
                    mission.state = state;
                }
                fill(&mut mission.ended_at, time);
                mission.ending = Some((found["type"].into(), found["reason"].into()));
            }
        } else if body.contains("> Planet '") {
            if let Some(found) = PLANET.captures(body) {
                self.worlds.insert(found["zone"].into(), found["name"].to_lowercase());
            }
        } else if body.contains("<Join PU>") {
            self.enter_universe(time);
        } else if body.contains("<SystemQuit>") {
            self.closed = true;
        }
    }

    /// Traite une notification entière ; false tant que son texte n'est pas complet.
    fn notification(&mut self, text: &str, time: Option<&str>) -> bool {
        let Some(found) = NOTIFICATION.captures(text) else { return false };
        let (id, text) = (&found["id"], &found["text"]);
        if let Some(name) = blueprint_name(text) {
            self.blueprints.push(Blueprint { name, at: time.unwrap_or_default().into() });
            return true;
        }
        let (label, content) = text.split_once(':').unwrap_or(("", text));
        let (label, content) = (one_line(label).to_lowercase(), clean_text(content));
        if id == ZERO_GUID {
            if label == "contract shared" {
                self.shared = Some(content);
            }
            return true;
        }
        let objective_id = found["objective"].trim().to_owned();
        if objective_id.is_empty() {
            let accepted = label == "contract accepted";
            let mission = self.mission(id);
            mission.announced |= accepted;
            if mission.title.is_none() && !content.is_empty() {
                mission.title = Some(content);
            }
            fill(&mut mission.accepted_at, time);
            return true;
        }
        let objective = self.objective(id, &objective_id);
        if !content.is_empty() {
            objective.text = Some(content);
        }
        match label.as_str() {
            "objective complete" | "objective completed" => objective.state = ObjState::Completed,
            "objective failed" => objective.state = ObjState::Failed,
            "new objective" | "objective updated" => {}
            // Dans une autre langue, la seconde notification d'un objectif en est la fin.
            _ if objective.announced => objective.state = ObjState::Completed,
            _ => {}
        }
        objective.announced = true;
        objective.hidden = false;
        true
    }

    /// Les missions finies dont la fin vérifie `keep`, de la plus ancienne à la plus récente.
    fn ended_between(&self, keep: &dyn Fn(&str) -> bool) -> Vec<Value> {
        self.missions
            .iter()
            .filter(|m| m.state != "active")
            .filter(|m| m.ended_at.as_deref().is_some_and(|t| keep(t)))
            .map(|m| {
                json!({
                    "title": m.title, "contract": m.contract, "generator": m.generator,
                    "type": m.kind, "organization": m.organization, "world": m.world,
                    "state": m.state, "acceptedAt": m.accepted_at, "endedAt": m.ended_at,
                    "accepted": m.accepted, "announced": m.announced,
                    "ending": m.ending.as_ref().map(|(t, r)| json!({"type": t, "reason": r})),
                })
            })
            .collect()
    }

    /// Les blueprints reçus dans la même fenêtre.
    fn blueprints_between(&self, keep: &dyn Fn(&str) -> bool) -> Vec<Value> {
        self.blueprints
            .iter()
            .filter(|b| !b.at.is_empty() && keep(&b.at))
            .map(|b| json!({"name": b.name, "at": b.at}))
            .collect()
    }
}

// --- session (une exécution du jeu) ---------------------------------------------

#[derive(Default)]
struct Entry {
    start: String,
    end: String,
    branch: String,
    version: String,
    closed: bool,
    quit: String,
    universe: String,
    visits: Vec<String>,
    ships: Vec<String>,
    lost: Vec<Value>,
    quantum: u32,
    purchases: Vec<Value>,
    sales: Vec<Value>,
    kills: Vec<Value>,
    geid: String,
    character: String,
}

impl Entry {
    fn note_time(&mut self, time: Option<&str>) {
        let Some(t) = time else { return };
        if self.start.is_empty() {
            self.start = t.into();
        }
        self.end = t.into();
    }
}

/// Lit les lignes d'une exécution du jeu et en tire les événements du journal.
#[derive(Default)]
struct SessionReader {
    entry: Entry,
    /// id d'entité → classe de vaisseau, d'après les lignes de contrôle et de destruction.
    entities: HashMap<String, String>,
    /// Les entités que le joueur a pilotées.
    flown: HashSet<String>,
    in_universe: bool,
    started: bool,
    /// L'entrée de l'exécution précédente, rendue quand la suivante commence.
    finished: Option<Entry>,
}

impl SessionReader {
    /// Une nouvelle exécution du jeu commence : la précédente est rendue.
    fn new_run(&mut self, time: Option<&str>) {
        let previous = std::mem::take(&mut self.entry);
        // Une exécution sans aucune ligne datée n'est pas une session.
        if !previous.start.is_empty() {
            self.finished = Some(previous);
        }
        self.entities.clear();
        self.flown.clear();
        self.in_universe = false;
        self.started = true;
        self.entry.note_time(time);
    }

    fn add_ship(&mut self, entity: &str, class: &str) {
        let class = ship_class(class);
        self.entities.insert(entity.into(), class.clone());
        self.flown.insert(entity.into());
        if !class.is_empty() && !self.entry.ships.contains(&class) {
            self.entry.ships.push(class);
        }
    }

    fn feed(&mut self, line: &str) {
        let (time, body) = timestamp(line).map_or((None, line), |(time, rest)| (Some(time), rest.strip_prefix(' ').unwrap_or(rest)));
        let time = time.map(str::to_owned);
        let time = time.as_deref();

        if body.contains("Executable: ") {
            if let Some(found) = BRANCH.captures(body) {
                self.new_run(time);
                self.entry.branch = found[1].to_string();
                return;
            }
        } else if body.contains("] Environment: ") && self.entry.branch.is_empty() {
            if let Some(found) = ENVIRONMENT.captures(body) {
                let mut branch = found[1].to_string();
                if branch == "PUB" {
                    branch = "LIVE".into();
                }
                self.entry.branch = branch;
            }
        } else if body.contains("FileVersion: ") {
            if let Some(found) = VERSION.captures(body) {
                self.entry.version = found[1].to_string();
            }
        } else if body.contains("<Vehicle Control Flow>") && body.contains("releasing control token for") {
            if let Some(found) = RELEASE.captures(body) {
                self.add_ship(&found[2], &found[1]);
            }
        } else if body.contains("<Vehicle Destroyed>") {
            if let Some(found) = DESTROYED.captures(body) {
                let (entity, ship) = (found["entity"].to_string(), found["ship"].to_string());
                let class = ship_class(&ship);
                self.entities.insert(entity.clone(), class.clone());
                let level: u32 = found["level"].parse().unwrap_or(0);
                let owner = found["owner"].to_string();
                let flown = self.flown.contains(&entity);
                let own = !self.entry.geid.is_empty() && owner == self.entry.geid;
                let (killer, kg) = KILLER.captures(body)
                    .map(|k| (k["killer"].to_string(), k["kg"].to_string()))
                    .unwrap_or_default();
                if level >= 2 && (flown || own) {
                    self.entry.lost.push(json!({
                        "ship": class, "reason": found["reason"].trim(), "at": time.unwrap_or_default(),
                        "killer": killer,
                    }));
                }
                if !killer.is_empty() {
                    // Destruction avec un tueur identifié : c'est un kill (IA ou joueur).
                    self.entry.kills.push(json!({
                        "ship": class, "killer": killer, "killerGeid": kg,
                        "victimOwner": owner, "at": time.unwrap_or_default(),
                    }));
                }
            }
        } else if body.contains("ShopBuyRequest") {
            let v = bracket_values(body);
            self.entry.purchases.push(json!({
                "item": clean_text(v.get("itemName").map(String::as_str).unwrap_or_default()),
                "shop": clean_text(v.get("shopName").map(String::as_str).unwrap_or_default()),
                "price": v.get("client_price").and_then(|p| p.replace(',', "").parse::<f64>().ok()).unwrap_or(0.0),
                "qty": v.get("quantity").and_then(|q| q.parse::<u32>().ok()).unwrap_or(1),
                "at": time.unwrap_or_default(),
            }));
        } else if body.contains("SendCommoditySellRequest") {
            let v = bracket_values(body);
            self.entry.sales.push(json!({
                "item": clean_text(v.get("itemName").map(String::as_str).unwrap_or_default()),
                "shop": clean_text(v.get("shopName").map(String::as_str).unwrap_or_default()),
                "amount": v.get("amount").and_then(|a| a.replace(',', "").parse::<f64>().ok()).unwrap_or(0.0),
                "qty": v.get("quantity").and_then(|q| q.parse::<u32>().ok()).unwrap_or(1),
                "at": time.unwrap_or_default(),
            }));
        } else if body.contains("SendCommodityBuyRequest") {
            // Achat de commodités au kiosque : même forme qu'un achat en boutique.
            let v = bracket_values(body);
            self.entry.purchases.push(json!({
                "item": clean_text(v.get("itemName").map(String::as_str).unwrap_or_default()),
                "shop": clean_text(v.get("shopName").map(String::as_str).unwrap_or_default()),
                "price": v.get("client_price").and_then(|p| p.replace(',', "").parse::<f64>().ok()).unwrap_or(0.0),
                "qty": v.get("quantity").and_then(|q| q.parse::<u32>().ok()).unwrap_or(1),
                "at": time.unwrap_or_default(),
            }));
        } else if body.contains("Quantum Drive Arrived - Arrived at Final Destination") {
            self.entry.quantum += 1;
        } else if body.contains("<Join PU>") {
            if !self.in_universe {
                self.in_universe = true;
                if self.entry.universe.is_empty() {
                    self.entry.universe = time.unwrap_or_default().into();
                }
            }
        } else if body.contains("gamerules=\"") {
            if let Some(found) = GAMERULES.captures(body) {
                let rules = &found["rules"];
                let place = if rules.split('|').any(|r| r.trim() == "SC_Default") {
                    Some("univers")
                } else if rules.contains("EA_") {
                    Some("arène")
                } else {
                    None
                };
                if let Some(place) = place {
                    if self.entry.visits.last() != Some(&place.to_string()) {
                        self.entry.visits.push(place.into());
                    }
                }
            }
        } else if body.contains("<SystemQuit>") {
            if let Some(found) = QUIT.captures(body) {
                self.entry.quit = found["reason"].trim().to_string();
            }
            self.entry.closed = body.contains("User closed");
        } else if body.contains("<AccountLoginCharacterStatus_Character>") {
            if let Some(found) = CHARACTER.captures(body) {
                self.entry.geid = found["geid"].to_string();
            }
            if let Some(found) = CHAR_NAME.captures(body) {
                self.entry.character = found["name"].trim().to_string();
            }
        }
        if body.contains("CActor::Kill: '") {
            // Anciens builds : morts d'acteurs (aujourd'hui seules les destructions de
            // vaisseaux nomment un tueur). Même forme de kill que les destructions.
            if let Some(found) = KILL.captures(body) {
                let rest = found["rest"].to_string();
                let killer = KILLER.captures(&rest).map(|k| k["killer"].to_string()).unwrap_or_default();
                self.entry.kills.push(json!({
                    "ship": "", "killer": if killer.is_empty() { "?".into() } else { killer },
                    "killerGeid": "", "victimOwner": "", "victim": found["victim"],
                    "at": time.unwrap_or_default(),
                }));
            }
        }
        self.entry.note_time(time);
    }
}

/// 'ANVL_Gladiator_222' → 'ANVL_Gladiator' : le suffixe numérique n'est pas la classe.
fn ship_class(name: &str) -> String {
    let mut class = name.to_string();
    if let Some(pos) = class.rfind('_') {
        if class[pos + 1..].bytes().all(|b| b.is_ascii_digit()) && !class[pos + 1..].is_empty() {
            class.truncate(pos);
        }
    }
    class
}

// --- lecture des fichiers -------------------------------------------------------

/// Les motifs qui font qu'une ligne vaut la peine d'être conservée au cache.
/// Tout le reste (spam de tracer) est jeté : le cache par fichier tient alors en quelques Mo.
const KEEP_MARKERS: [&str; 24] = [
    "Executable: ", "] Environment: ", "FileVersion: ",
    "<Vehicle Control Flow>", "<Vehicle Destroyed>", "<Join PU>", "<SystemQuit>",
    "<AccountLoginCharacterStatus_Character>", "ShopBuyRequest", "SendCommoditySellRequest",
    "SendCommodityBuyRequest", "Quantum Drive Arrived", "gamerules=\"",
    "CActor::Kill: '", NOTIFICATION_START,
    "<CObjectiveMarkerComponent::AddToPlayerDataBank>", "<ObjectiveUpserted>",
    "<ObjectiveComplete>", "<CMissionLogEntry::UpdateActiveObjective>",
    "SendCommsNotification ", "<CLocalMissionPhaseMarker::CreateMarker>",
    "<MissionEnded>", "<EndMission>", "> Planet '",
];

/// Une ligne utile au journal ? (sous-chaîne rapide, sans regex)
fn relevant(line: &str) -> bool {
    KEEP_MARKERS.iter().any(|m| line.contains(m))
}

/// Lit un fichier en flux (BufReader, sans copie UTF-8 globale) et ne garde que les
/// lignes utiles au parseur — les lignes de continuité d'une notification compris.
fn read_lines(path: &PathBuf) -> Vec<String> {
    use std::io::BufRead;
    let Ok(file) = std::fs::File::open(path) else { return vec![] };
    let mut out: Vec<String> = vec![];
    let mut keep_next = 0usize;
    for line in std::io::BufReader::with_capacity(1024 * 1024, file).split(b'\n') {
        let Ok(bytes) = line else { break };
        let end = bytes.len().saturating_sub(usize::from(bytes.last() == Some(&b'\r')));
        let line = String::from_utf8_lossy(&bytes[..end]);
        if relevant(&line) {
            keep_next = if line.contains(NOTIFICATION_START) { MAX_NOTIFICATION_LINES } else { 0 };
            out.push(line.into_owned());
        } else if keep_next > 0 && !line.is_empty() {
            // Ligne de continuité d'une notification en cours.
            out.push(line.into_owned());
            keep_next -= 1;
        }
    }
    out
}

/// Emplacement du cache des lignes utiles par fichier (LOCALAPPDATA sur Windows).
fn cache_dir() -> Option<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("APPDATA").map(PathBuf::from))?;
    let dir = base.join("ATERRE Compagnon").join("logbook-cache");
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir)
}

/// Clé de cache stable : nom du fichier + hash du chemin complet.
fn cache_key(path: &PathBuf) -> Option<String> {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    path.hash(&mut h);
    Some(format!("{:x}", h.finish()))
}

/// Les lignes utiles d'un fichier, avec cache incrémental : si le fichier n'a pas
/// changé (taille + horodatage identiques), on relit le cache au lieu du disque.
fn cached_lines(path: &PathBuf, name: &str) -> Vec<String> {
    let meta = std::fs::metadata(path).ok();
    let stamp = meta.as_ref().and_then(|m| {
        let modified = m.modified().ok()?;
        let secs = modified.duration_since(std::time::UNIX_EPOCH).ok()?;
        Some(format!("{}-{}", m.len(), secs.as_secs()))
    });
    let (Some(stamp), Some(key)) = (stamp, cache_key(path)) else {
        return read_lines(path);
    };
    if let Some(dir) = cache_dir() {
        let cache_file = dir.join(format!("{key}.json"));
        if let Ok(text) = std::fs::read_to_string(&cache_file) {
            if let Ok(cached) = serde_json::from_str::<Value>(&text) {
                if cached.get("stamp").and_then(Value::as_str) == Some(stamp.as_str()) {
                    if let Some(lines) = cached.get("lines").and_then(Value::as_array) {
                        return lines.iter().filter_map(Value::as_str).map(str::to_owned).collect();
                    }
                }
            }
        }
        let lines: Vec<Value> = read_lines(path).into_iter().map(Value::from).collect();
        let _ = std::fs::write(&cache_file, serde_json::to_string(&json!({ "stamp": stamp, "name": name, "lines": lines })).unwrap_or_default());
        return lines.into_iter().filter_map(|v| v.as_str().map(str::to_owned)).collect();
    }
    read_lines(path)
}

/// Les fichiers du canal, du plus ancien au plus récent : les logbackups puis game.log.
fn channel_files(channel_path: &str) -> Vec<(PathBuf, String)> {
    let root = PathBuf::from(channel_path.trim().trim_matches('"'));
    let game = root.join("game.log");
    let mut backups: Vec<(std::time::SystemTime, PathBuf)> = std::fs::read_dir(root.join("logbackups"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let p = e.path();
            if p.extension().and_then(|e| e.to_str()) == Some("log") {
                let modified = e.metadata().ok()?.modified().ok()?;
                Some((modified, p))
            } else {
                None
            }
        })
        .collect();
    backups.sort();
    // Seuls les vrais logs de session (PSOCacheGen*.log n'en est pas un).
    backups.retain(|(_, p)| p.file_stem().and_then(|s| s.to_str()).unwrap_or("\0").starts_with("Game"));
    let taken = backups.len().saturating_sub(MAX_BACKUPS);
    let mut files: Vec<(PathBuf, String)> = backups[taken..]
        .iter()
        .map(|(_, p)| {
            let name = p.file_stem().and_then(|s| s.to_str()).unwrap_or("log").to_string();
            (p.clone(), name)
        })
        .collect();
    if game.is_file() {
        files.push((game, "game.log".into()));
    }
    files
}

/// Le journal complet du canal : une entrée JSON par exécution du jeu.
/// Le parcours de plusieurs Go de logs se fait hors du fil principal.
#[tauri::command]
pub async fn sc_logbook(channel_path: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || parse_channel(&channel_path))
        .await
        .map_err(|e| format!("tâche de lecture interrompue : {e}"))?
}

/// Le parcours de plusieurs Go de logs : tout le parsing, hors du fil principal.
fn parse_channel(channel_path: &str) -> Result<Value, String> {
    let root = PathBuf::from(channel_path.trim().trim_matches('"'));
    if !root.join("Bin64").join("StarCitizen.exe").is_file() {
        return Err("Ce dossier n'est pas un canal Star Citizen valide.".into());
    }
    let files = channel_files(channel_path);
    let mut reader = SessionReader::default();
    let mut tracker = MissionTracker::default();
    let mut entries: Vec<Value> = vec![];
    let mut files_read: Vec<Value> = vec![];

    for (path, name) in &files {
        let lines = cached_lines(path, name);
        if lines.is_empty() {
            continue;
        }
        files_read.push(json!({"name": name, "lines": lines.len()}));
        for line in &lines {
            if line.is_empty() {
                continue;
            }
            tracker.feed(line);
            reader.feed(line);
            // Une nouvelle exécution a commencé : l'entrée précédente est complète.
            if let Some(previous) = reader.finished.take() {
                entries.push(finish_entry(previous, &tracker));
            }
        }
    }
    // La dernière exécution (le log courant peut ne pas finir par un démarrage).
    if reader.started || !reader.entry.start.is_empty() {
        let last = std::mem::take(&mut reader.entry);
        entries.push(finish_entry(last, &tracker));
    }

    let total = entries.len();
    Ok(json!({"entries": entries, "files": files_read, "runs": total}))
}

/// Complète une entrée avec les missions et blueprints finis pendant la session,
/// puis la rend en JSON (champs camelCase pour le front).
fn finish_entry(entry: Entry, tracker: &MissionTracker) -> Value {
    let (missions, blueprints) = if entry.start.is_empty() {
        (vec![], vec![])
    } else {
        let to = (entry.end > entry.start).then_some(entry.end.clone());
        let within = |t: &str| t >= entry.start.as_str() && to.as_deref().is_none_or(|to| t <= to);
        (tracker.ended_between(&within), tracker.blueprints_between(&within))
    };
    json!({
        "start": entry.start, "end": entry.end, "branch": entry.branch, "version": entry.version,
        "closed": entry.closed, "quit": entry.quit, "universe": entry.universe,
        "visits": entry.visits, "ships": entry.ships, "lost": entry.lost,
        "quantum": entry.quantum, "purchases": entry.purchases, "sales": entry.sales,
        "kills": entry.kills, "missions": missions, "blueprints": blueprints,
        "geid": entry.geid, "character": entry.character,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(time: &str, body: &str) -> String {
        format!("<{time}> [Notice] {body}")
    }

    fn read_runs(name: &str, body: &[String]) -> Vec<Value> {
        let dir = std::env::temp_dir().join(format!("aterre_logbook_test_{}_{}", std::process::id(), name));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("Bin64")).unwrap();
        std::fs::write(dir.join("Bin64").join("StarCitizen.exe"), b"").unwrap();
        std::fs::write(dir.join("game.log"), body.join("\n")).unwrap();
        let json = parse_channel(&dir.to_string_lossy()).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
        json["entries"].as_array().unwrap().clone()
    }

    #[test]
    fn une_session_complete() {
        let entries = read_runs("complete", &[
            // Formats réels (build 5.0.205) : pas de marqueur « > » sur l'entête.
            line("2030-01-01T10:00:00.000Z", "Executable: C:/RSI/StarCitizen/LIVE/Bin64/StarCitizen.exe"),
            line("2030-01-01T10:00:01.000Z", "FileVersion: 5.0.205.51942"),
            line("2030-01-01T10:01:00.000Z", "<AccountLoginCharacterStatus_Character> Character: createdAt 1797651291989 - updatedAt 1797651292337 - geid 1234567890 - accountId 1420768 - name TestPilot - state STATE_CURRENT [Team_GameServices][Login]"),
            line("2030-01-01T10:02:00.000Z", "<Join PU> address[10.0.0.1] port[1] shard[pub_test_1]"),
            line("2030-01-01T10:03:00.000Z", "<SHUDEvent_OnNotification> Added notification \"Contract Accepted:  Made-up Patrol <EM4>[175 Rep] [BP]</EM4>: \" [1] to queue. New queue size: 1, MissionId: [11111111-2222-3333-4444-555555555555], ObjectiveId: [] [Missions]"),
            line("2030-01-01T10:04:00.000Z", "<EndMission> Ending mission for player. MissionId[11111111-2222-3333-4444-555555555555] Player[TestPilot] PlayerId[1234567890] CompletionType[Complete] Reason[Mission Ended] [Team_MissionFeatures][Mission]"),
            line("2030-01-01T10:05:00.000Z", "<SHUDEvent_OnNotification> Added notification \"Received Blueprint: ParaMed Refill: \" [2] to queue. New queue size: 1, MissionId: [11111111-2222-3333-4444-555555555555], ObjectiveId: [] [Missions]"),
            line("2030-01-01T10:06:00.000Z", "<Vehicle Control Flow> CVehicleMovementBase::ClearDriver: Local client node [1234567890] releasing control token for 'ANVL_Gladiator_222' [222] [Team_CGP4][Vehicle]"),
            line("2030-01-01T10:07:00.000Z", "<Vehicle Destroyed> Vehicle 'Gladiator' [222] class 'ANVL_Gladiator' (owner player [1234567890], driver [1234567890]) destroyed: reason [Combat] level [1] -> [2] flags [4066] killer 'Bad_Guy_99' [7654321] authority [0] [Team_CGP4][Vehicle]"),
            line("2030-01-01T10:08:00.000Z", "<Vehicle Destroyed> Vehicle 'Reliant_AI' [333] class 'MISC_Reliant_PU_AI_CRIM' (owner player [0], driver [0]) destroyed: reason [Combat] level [0] -> [2] flags [4066] killer 'TestPilot' [1234567890] authority [0] [Team_CGP4][Vehicle]"),
            line("2030-01-01T10:09:00.000Z", "<Quantum Drive Arrived - Arrived at Final Destination> [ItemNavigation][CL][32164] | NOT AUTH | RSI_Perseus_1[1]|CSCItemNavigation::OnQuantumDriveArrived|Quantum Drive has arrived"),
            line("2030-01-01T10:10:00.000Z", "<CEntityComponentShoppingProvider::SendStandardItemBuyRequest> Sending SShopBuyRequest - playerId[1234567890] shopId[990881909240] shopName[SCShop_H_Pharmacy_Levski] kioskId[0] client_price[7750.000000] itemClassGUID[805b6ef1-ee22-4a65-90fb-3ff610b843f4] itemName[paraMed_refill_01_01_01] quantity[31] currencyType[UEC] [Team_CoreGameplayFeatures][Shops][UI]"),
            line("2030-01-01T10:11:00.000Z", "<CEntityComponentCommodityUIProvider::SendCommoditySellRequest> shopName[(Levski. Trade kiosk)] amount[(12500)] itemName[(Laranite)] quantity[(10)]"),
            line("2030-01-01T10:12:00.000Z", "<SystemQuit> CSystem::Quit invoked with - cause=30016, reason=User closed the application, exitCode=0, thread id=18372 [Team_Unknown][System]"),
        ]);
        assert_eq!(entries.len(), 1);
        let e = &entries[0];
        assert_eq!(e["branch"], "LIVE");
        assert_eq!(e["version"], "5.0.205");
        assert_eq!(e["closed"], true);
        assert_eq!(e["character"], "TestPilot");
        assert_eq!(e["ships"], json!(["ANVL_Gladiator"]));
        assert_eq!(e["quantum"], 1);
        assert_eq!(e["lost"].as_array().unwrap().len(), 1);
        assert_eq!(e["lost"][0]["reason"], "Combat");
        assert_eq!(e["lost"][0]["killer"], "Bad_Guy_99");
        assert_eq!(e["missions"].as_array().unwrap().len(), 1);
        assert_eq!(e["missions"][0]["title"], "Made-up Patrol [175 Rep] [BP]");
        assert_eq!(e["missions"][0]["state"], "completed");
        assert_eq!(e["blueprints"][0]["name"], "ParaMed Refill");
        assert_eq!(e["purchases"][0]["price"], 7750.0);
        assert_eq!(e["purchases"][0]["qty"], 31);
        assert_eq!(e["sales"][0]["amount"], 12500.0);
        // Un kill avec tueur identifié (IA ici), le notre en l'occurrence.
        assert_eq!(e["kills"].as_array().unwrap().len(), 2);
        assert_eq!(e["kills"][1]["killer"], "TestPilot");
        assert_eq!(e["kills"][1]["ship"], "MISC_Reliant_PU_AI_CRIM");
        assert_eq!(e["kills"][1]["killerGeid"], "1234567890");
    }

    #[test]
    fn deux_exécutions_rapprochées_font_deux_entrées() {
        let entries = read_runs("tworuns", &[
            line("2030-01-01T10:00:00.000Z", "Executable: C:/RSI/StarCitizen/LIVE/Bin64/StarCitizen.exe"),
            line("2030-01-01T10:01:00.000Z", "<Join PU> address[10.0.0.1] port[1] shard[shard]"),
            line("2030-01-01T10:02:00.000Z", "Executable: C:/RSI/StarCitizen/LIVE/Bin64/StarCitizen.exe"),
            line("2030-01-01T10:03:00.000Z", "<Join PU> address[10.0.0.2] port[1] shard[shard]"),
        ]);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0]["start"], "2030-01-01T10:00:00.000Z");
        assert_eq!(entries[1]["start"], "2030-01-01T10:02:00.000Z");
    }

    #[test]
    fn une_mission_reprise_après_crash_est_interrompue() {
        let entries = read_runs("crash", &[
            line("2030-01-01T10:00:00.000Z", "Executable: C:/RSI/StarCitizen/LIVE/Bin64/StarCitizen.exe"),
            line("2030-01-01T10:01:00.000Z", "<SHUDEvent_OnNotification> Added notification \"Contract Accepted:  Made-up Patrol: \" [1] to queue. New queue size: 1, MissionId: [11111111-2222-3333-4444-555555555555], ObjectiveId: [] [Missions]"),
            // crash : pas de SystemQuit, nouvelle exécution
            line("2030-01-01T10:20:00.000Z", "Executable: C:/RSI/StarCitizen/LIVE/Bin64/StarCitizen.exe"),
            line("2030-01-01T10:21:00.000Z", "<Join PU> address[10.0.0.2] port[1] shard[shard]"),
        ]);
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[1]["missions"].as_array().unwrap().len(), 1);
        assert_eq!(entries[1]["missions"][0]["state"], "interrupted");
    }

    #[test]
    fn les_fichiers_pso_sont_ignorés() {
        let dir = std::env::temp_dir().join(format!("aterre_logbook_test_{}_pso", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("Bin64")).unwrap();
        std::fs::create_dir_all(dir.join("logbackups")).unwrap();
        std::fs::write(dir.join("Bin64").join("StarCitizen.exe"), b"").unwrap();
        std::fs::write(dir.join("logbackups").join("PSOCacheGen Build(1) 01 Jan.log"),
            line("2030-01-01T10:00:00.000Z", "Executable: C:/RSI/StarCitizen/LIVE/Bin64/StarCitizen.exe")).unwrap();
        let json = parse_channel(&dir.to_string_lossy()).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(json["entries"].as_array().unwrap().len(), 0);
        assert_eq!(json["files"].as_array().unwrap().len(), 0);
    }

    #[test]
    fn horodatages_invalides_ignorés() {
        assert_eq!(timestamp("<2030-01-01T10:00:00.000Z> x"), Some(("2030-01-01T10:00:00.000Z", " x")));
        for l in ["", "<", "2030", "<2030-01-01T10:00:00>", "<2030-01-01TZ>", "<2030-01-0éT10Z>", "<2030-01-01 10:00Z>", "<EM4>x"] {
            assert_eq!(timestamp(l), None, "{l}");
        }
    }
}

