/* Test d'intégration du hub mobile : démarre le vrai serveur HTTP (mobile_server),
   puis joue le scénario complet en HTTP réel :
   1. hub désactivé → 404 sur /
   2. activation (code généré) → page servie avec le JS correct (placeholder remplacé)
   3. appairage avec mauvais code → 403
   4. appairage avec le bon code → 200 + jeton
   5. action avec jeton → 200 (ou erreur « action absente » si catalogue vide)
   6. action avec mauvais jeton → 403
   7. SSE avec jeton valide → reçoit au moins une trame `data: {…}`
   Exécuter : cargo run --example hub_integration_test */

#[path = "../src/mobile_binds.rs"]
mod mobile_binds;
#[path = "../src/keys.rs"]
mod keys;

// Stub minimal de tauri (mobile_server utilise AppHandle + Manager pour la télémétrie).
// On ne teste pas la boucle SSE via tauri ici : on teste la partie HTTP pure réimplémentée
// ci-dessous avec les mêmes handlers… trop fragile. Plutôt : on inclut mobile_server tel quel
// avec un module tauri mocké.
