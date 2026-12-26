# Publier les mises à jour d'ATERRE Compagnon

Principe : l'application interroge une adresse (un fichier `latest.json`). Si le numéro de version y est plus récent, elle propose
« Installer et redémarrer » : elle télécharge l'installeur, **vérifie sa signature** avec la clé publique intégrée, l'installe et se relance.
Plus besoin de réinstaller à la main. Il faut donc **héberger deux fichiers** : `latest.json` et l'installeur.

## 1. À faire une seule fois
1. Dans le dossier du projet (PowerShell) : `.\scripts\setup-updater.ps1`
   - crée ta clé de signature (`%USERPROFILE%\.tauri\aterre-compagnon.key`) et inscrit la clé **publique** dans `src-tauri\tauri.conf.json` ;
   - **sauvegarde la clé privée** (`.key`) à part et ne la partage jamais : sans elle, plus aucune mise à jour possible pour les applis déjà installées ;
   - pour une 1re version avec cette clé, **compile et réinstalle une fois à la main** (les versions déjà installées avec la clé de démonstration ne peuvent pas se mettre à jour).
2. L'adresse de mise à jour est déjà réglée sur ton GitLab (voir §3).

## 2. À chaque nouvelle version
1. `.\scripts\set-version.ps1 1.6.0` (met à jour les 3 fichiers de version).
2. `$env:GITLAB_TOKEN = "glpat-…"` (ton jeton, voir §3 ; il reste dans cette fenêtre PowerShell, rien n'est enregistré).
3. `.\scripts\release.ps1 -Notes "Ce qui change…" -Publish`
   Le script compile, signe, envoie l'installeur, publie `latest.json` puis **vérifie sans identifiant** que tout est téléchargeable.
   Sans `-Publish`, il prépare seulement le dossier `release\` (rien n'est envoyé).
4. Teste : dans une ancienne version de l'appli, ⚙ Réglages → Général → « Rechercher une mise à jour ».

> Si PowerShell refuse les scripts (« n'est pas signé numériquement ») : `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force`
> puis `Get-ChildItem .\scripts\*.ps1 | Unblock-File` (valable pour la fenêtre en cours seulement).

## 3. Hébergement : ton GitLab (configuration actuelle)
Projet **public** `creaziapp/aterre-compagnon-updates` (n° 2) : il ne contient que `latest.json` et les installeurs, jamais le code.
L'application lit `https://gitlab.razi3l.appboxes.co/creaziapp/aterre-compagnon-updates/-/raw/main/latest.json` **sans identifiant**.

À faire une fois dans GitLab :
1. **Jeton d'accès** : projet `aterre-compagnon-updates` → Settings → Access tokens → « Add new token » : nom `release`, rôle **Maintainer**
   (la branche `main` est protégée : un rôle plus faible ne peut pas y publier), portée **api**, date d'expiration au choix. Copie le jeton (affiché une seule fois).
2. **Visibilité** : Settings → General → Visibility : projet **Public**, et « Package registry » ouvert à tous.
   (Si le registre de paquets n'est pas lisible sans compte, le script le détecte et range l'installeur dans le dépôt, dossier `releases/`.)
3. Facultatif : Settings → CI/CD → décocher « Default to Auto DevOps pipeline » (évite des pipelines inutiles à chaque publication).
4. Garde le service accessible depuis Internet avec un certificat https valide (les mises à jour échouent sinon).

Le projet privé `aterre-compagnon` sert à ta sauvegarde du code (`git remote add origin https://gitlab.razi3l.appboxes.co/creaziapp/aterre-compagnon.git`, puis `git push -u origin main`).
**Ne mets jamais la clé de signature (`.key`) ni le jeton dans un dépôt.**

Alternatives : hébergement sur ton site WordPress (`wp-content/uploads/compagnon/`) ou GitHub Releases : même principe, change l'adresse dans `src-tauri\tauri.conf.json` → `plugins.updater.endpoints`.

## 4. Sécurité
- Seul un installeur **signé avec ta clé privée** est accepté : même si quelqu'un modifiait le fichier hébergé, l'application le refuserait.
- Si tu changes de clé, les applis installées avec l'ancienne ne se mettront plus à jour (réinstallation manuelle nécessaire).
- Premier lancement de l'installeur par un nouvel utilisateur : Windows SmartScreen peut afficher « éditeur inconnu » tant que l'installeur
  n'est pas signé avec un certificat de signature de code (payant). Ça ne bloque pas : « Informations complémentaires » → « Exécuter quand même ».

## 5. Et le Microsoft Store ?
Le Store **n'évite pas** le système de mise à jour ci-dessus, et demande plus de choses :
- **Compte développeur** Microsoft (inscription individuelle ; vérifie les conditions et tarifs en vigueur le jour de l'inscription).
- **Voie « EXE/MSI hébergé »** (la plus simple avec Tauri) : l'installeur doit être **signé avec un certificat de signature de code d'une autorité reconnue**
  (un certificat auto-signé est refusé), s'installer **silencieusement**, embarquer le composant WebView2 hors-ligne, et être accessible à une **adresse https fixe par version**.
  Le Store ne pousse pas les mises à jour d'un EXE/MSI : c'est ton système de mise à jour intégré qui continue de travailler.
- **Voie « MSIX »** : Microsoft signe le paquet et gère les mises à jour, mais Tauri ne produit pas de MSIX nativement (outillage supplémentaire à mettre en place).
- Un certificat de signature de code coûte (de l'ordre de la centaine d'euros par an ; Microsoft propose aussi un service de signature à l'abonnement, avec conditions d'éligibilité).
- Il faut aussi : page de politique de confidentialité, captures d'écran, classification d'âge, et accepter la revue de certification.
**Conseil** : commence par l'hébergement gratuit (§3). Le Store ne vaut le coup que si tu veux la visibilité de la boutique ou supprimer l'alerte SmartScreen — dans ce cas, le certificat de signature de code règle aussi SmartScreen sans passer par le Store.
