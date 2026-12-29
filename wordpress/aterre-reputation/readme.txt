=== ATERRE Reputation ===
Contributors: aterre
Tags: star citizen, reputation, contracts, api rest
Requires at least: 6.0
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 1.1.0
License: GPL-2.0-or-later

Catalogue officiel des organisations de Star Citizen qui donnent des contrats (échelles de rangs et points, données 5.0), servi à l'application ATERRE Compagnon.

== Description ==

Le plugin expose le catalogue des organisations qui donnent des contrats via l'API REST :

    GET /wp-json/aterre-rep/v1/orgs

Réponse : `{ version, updated, scales: [{key, label, ranks: [{name, points}]}], orgs: [{name, scale}] }`.

L'application **ATERRE Compagnon** synchronise ce catalogue automatiquement (une fois par session, ou via le bouton « ↻ Synchroniser » de la page Réputations). Réponse mise en cache avec ETag (304 si inchangé) et en-têtes CORS ouverts.

Pour mettre à jour les données après un patch de Star Citizen : éditez `includes/data.php`, puis incrémentez la constante `ATERRE_REP_VERSION`.

== Installation ==

1. Envoyez le dossier `aterre-reputation` dans `wp-content/plugins/` (ou importez le zip via Extensions → Ajouter).
2. Activez l'extension.
3. Vérifiez la page Réglages → ATERRE Reputation.

== Changelog ==

= 1.1.0 =
* Réglages → ATERRE Reputation : édition manuelle complète du catalogue (échelles, rangs, organisations), stocké en base.
* Bouton « ↻ Synchroniser depuis la source » : import d'un JSON distant (même format que l'API, ex. fichier brut GitHub maintenu après les datamines).
* Bouton « Restaurer les valeurs embarquées » (retour aux données d'origine du plugin).

= 1.0.0 =
* Catalogue initial : 5 échelles de rangs (Security, Contractor, Bounty Hunters Guild, Hauling, Guild 5.0) et 40 organisations qui donnent des contrats.
* Endpoint REST /wp-json/aterre-rep/v1/orgs avec ETag + CORS.
* Page Réglages → ATERRE Reputation (état du catalogue).
