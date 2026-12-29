/* Outil de maintenance : régénère src/binds-default.ts depuis un profil complet du jeu.
   Usage : cargo run --example dump_binds [chemin_du_fichier_xml]
   (par défaut : le profil complet stelliverse de la machine de dev) */

use aterre_compagnon_lib::binds::{parse_binds_xml, read_binds_dir};
use std::path::Path;

fn main() {
    let mappings = r"D:\Roberts Space Industries\StarCitizen\LIVE\user\client\0\controls\mappings";
    let files = read_binds_dir(Path::new(mappings)).expect("lecture mappings");
    // Le profil complet = le fichier avec le plus d'actions.
    let best = files.iter().max_by_key(|f| f.total).expect("aucun fichier");
    println!("Profil complet retenu : {} ({} actions)", best.file, best.total);

    // On resserre : on ne garde que action/mods/key/mode (+ nom de groupe).
    let mut out = String::from("// Généré par cargo run --example dump_binds — défauts clavier Star Citizen.\n");
    out.push_str("// NE PAS ÉDITER À LA MAIN : régénérer depuis un profil complet du jeu.\n");
    out.push_str("import type { BindMap } from './binds';\n\n");
    out.push_str("export const DEFAULT_BINDS: BindMap[] = ");
    // sérialisation manuelle compacte
    let mut maps_out: Vec<String> = Vec::new();
    for map in &best.maps {
        let acts: Vec<String> = map
            .actions
            .iter()
            .map(|a| {
                let mods = a
                    .mods
                    .iter()
                    .map(|m| format!("'{}'", m.replace('\'', "\\'")))
                    .collect::<Vec<_>>()
                    .join(",");
                format!(
                    "{{action:'{}',input:'{}',mods:[{}],key:'{}',mode:'{}'}}",
                    a.action.replace('\'', "\\'"),
                    a.input.replace('\'', "\\'"),
                    mods,
                    a.key.replace('\'', "\\'"),
                    a.mode.replace('\'', "\\'"),
                )
            })
            .collect();
        maps_out.push(format!("{{name:'{}',actions:[{}]}}", map.name.replace('\'', "\\'"), acts.join(",")));
    }
    out.push_str(&format!("[{}];\n", maps_out.join(",")));

    let dest = Path::new(env!("CARGO_MANIFEST_DIR")).join("..").join("src").join("binds-default.ts");
    std::fs::write(&dest, out).expect("écriture");
    println!("Écrit : {}", dest.display());
    let _ = parse_binds_xml; // silence si inutilisé
}
