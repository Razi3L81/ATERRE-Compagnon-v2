# Star Citizen SDK — copies embarquées

Ce dossier contient des copies de trois crates du **Star Citizen SDK** de Cloud Imperium Games
(https://github.com/cig-oss/starcitizen-sdk, version 5.0.4, schéma `sc.game.telemetry.v1`) :
`sc-telemetry-proto`, `sc-telemetry-client` et `sc-field-catalog`.
Licence : « Star Citizen Developer Terms and Licence » (fichiers `LICENSE` et `NOTICE` à la racine de `src-tauri/`).

## Modifications apportées (ATERRE Compagnon)
- `sc-telemetry-proto/build.rs` et `Cargo.toml` : ajout de la dépendance de build `protoc-bin-vendored`, pour compiler les `.proto`
  sans installer `protoc` séparément.
- `sc-telemetry-client/Cargo.toml` : suppression de la section `[dev-dependencies]` (le serveur factice de test n'est pas embarqué).
- Suppression des dossiers `tests/` et `examples/`.
Aucune autre modification : les schémas `.proto` et le code des crates sont ceux du SDK.

ATERRE Compagnon est un projet communautaire **indépendant**, non officiel, ni approuvé ni soutenu par Cloud Imperium Games ou RSI.
