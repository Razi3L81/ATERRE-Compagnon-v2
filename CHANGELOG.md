# CHANGELOG — ATERRE Compagnon

## 2.0.8 (2027-01-02)

### ⚒ Nouveau module Craft (plugin ATERRE - Craft)
- Catalogue des **1711 blueprints** du site (API `/sc-craft/v1`), recherche par nom **ou par matériau**, filtre par catégorie en français.
- **Fiche en fenêtre popup** comme sur le site : matériaux par pièce, **qualité de fabrication réglable** (qualité globale + par pièce, curseurs 0–1000), effets recalculés en direct, lieux de minage par matériau.
- **File Fabricator** : bouton « ⚒ Ajouter au Fabricator », quantités, **« ✕ Supprimer » rouge**, ressources **agrégées** (une ligne par matériau, plus de doublons), badge du compteur synchronisé.

### 📓 Journal de bord
- Lecture des game.log **rapide et complète** : flux en Rust avec cache incrémental par fichier (seuls les fichiers modifiés sont relus), plus de limite de taille — les longs logchargements ne bloquent plus.
- **Bug des sessions fusionnées corrigé** : les horodatages illisibles ne détruisent plus l'historique, toutes les sessions s'affichent de nouveau.
- **Blueprints reçus cliquables** : un clic ouvre directement la fiche Craft du BP (Journal et onglet Blueprints).

### 🔌 Divers
- Intégration au registre des modules de l'App Bridge (logbook + craft pilotables depuis WordPress).

## 2.0.7 (2027-01-01)

### 🆕 Hub mobile « ATERRE Cockpit »
- Ton téléphone/tablette devient un tableau de bord déporté : le compagnon fait tourner un petit serveur local, le mobile se connecte en Wi-Fi et reçoit la télémétrie en direct.
- **Appairage par QR code** (le code d'appairage est embarqué dans le QR) ; le lien manuel reste en secours.
- Pages **VOL** (boucliers, jauges, vitesse, graphes, boutons cockpit), **TRAJET**, **PUISSANCE** (pips + lampes), **ARMES**.
- Design type cockpit **Citizen Telemetry**, habillé aux couleurs ATERRE (rouge), cadres chanfreinés, anneau de boucliers fidèle au schéma du jeu.
- Actions envoyées **via le SDK de télémétrie** (aucune touche clavier nécessaire) : train, lumières, portes, verrouillage, « Prêt au vol » en 2 temps, etc.

### ☑ Page TRAJET sur le mobile
- La route de trading posée sur le PC (marchandise, profit, ROI, arrêts, actions à faire) s'affiche en direct sur le téléphone, avec l'avancement étape par étape et tes stats de courses (jour / semaine / total).
- Le module **« Second écran » (page du site WordPress) est retiré** — son contenu vit maintenant dans le hub mobile.

### ✏️ Éditeur du tableau de bord (PC)
- Reprise complète : les tuiles se rangent **en séquence** (fini les chevauchements et coordonnées volantes), Ranger fiable, tuiles vides de calage réglables en largeur/hauteur.
- L'aperçu PC est porté au **skin ATERRE** (anneau de boucliers géométrie exacte, interrupteur à slide chanfreiné) et déclenche **réellement** les actions pour tester au clic.
- Le widget **Trajet** est disponible dans la palette (PC et mobile), avec la page TRAJET dans le layout par défaut.
- Recherche de champs et d'actions, libellés personnalisés, cache des listes réinitialisé à l'ouverture.

### 🔄 Mises à jour
- Messages d'erreur clairs quand le serveur de MAJ est injoignable (plus d'erreur brute).
- **Version Microsoft Store : l'app ne consulte plus jamais le serveur GitLab** — le bouton de Réglages ouvre la page Mises à jour du Store. Les builds GitLab conservent leur canal.
- Retrait de l'action « Auto-land » du widget cockpit (le jeu la refuse).

### 🛠 Divers
- Correction du rendu des boutons 3 colonnes (mobile et PC) et des pips segmentés.
- Diagnostic des actions du hub dans les Réglages, statut du hub fiable (seul « ok » du jeu compte).
- Pack de voix auto-installé depuis le site, diagnostic manette/joystick, couverture des fenêtres de région HUD, capture clavier des touches mobiglas.
- Packaging MSIX : la version du paquet suit exactement le manifeste.

## 2.0.6 (2026-12-29)

### 🎙 Voix & alertes
- **Alertes vocales** : synthèse locale (voix françaises prioritaires, anglaises au choix), 7 alertes prêtes depuis le catalogue officiel, alertes personnalisées avec test, cooldowns, interrupteur général (désactivé par défaut).
- **Packs de voix pré-générés** : import d'un pack (fichiers audio), prioritaire sur la voix système avec repli automatique — même voix pour tous les membres.
- **Annonces d'atterrissage** : altitude 100 → 5 m, « vérifie le train », « trop vite », « posé ».
- **Valeurs figées** : si le jeu ne répond plus, les valeurs du HUD sont grisées avec bandeau d'avertissement (4 s).
- **ATERRE Studio** : studio de voix local (OmniVoice, GPU) — tirage de voix, composition (sexe, ton, âge, accent), clonage par audio de référence, 25 phrases préchargées + phrases personnalisées, console en direct, export du pack et publication sur le site.
- Script de génération Azure TTS en repli (gratuit F0).

### 🏢 Le Compagnon de l'org
- **Packs de voix distribués par le site** : les officiers publient un pack (ATERRE Studio local ou page WP « ATERRE Studio »), les membres l'importent en un clic (« ⇩ Depuis le site »).
- **Timers partagés** : le timer du Vault se partage avec l'org — comptes à rebours visibles par tous, rafraîchis depuis le site (plugin ATERRE – Timers).
- **Routes partageables** : export/import d'une route de trade par code texte (`ATERRE-ROUTE:…`) — Discord, clipboard, zéro serveur.
- **Galerie de HUD** : les membres déposent leurs dispositions sur le site (modération), installation en un clic dans l'app.

### 🧭 HUD 2.0
- **5 presets** : Complet, Combat, Minier, Transport, Minimal.
- **6 thèmes** : acier, néon, ambre, verde, violet, neige.
- **Export/import** de la disposition HUD (JSON).
- **Carte OBS** : page standalone transparente sur http://127.0.0.1:2943/ (source navigateur OBS) — vaisseau, mode, coque/boucliers/carburant/quantum, vitesse, train, valeurs figées.
- **My Runs** : profits réels des routes suivies (jour / semaine / total), historique.

### 🖥 Application
- **Masquage automatique du HUD (mobiglas)** : F1/F2/F11 basculent, Échap ferme — uniquement quand Star Citizen est au premier plan ; touches configurables (clavier + manette/joystick via gilrs).
- **Démarrage durci** : affichage en ~3 s, insensible à un site lent ou injoignable (cache local + délai 4 s), auto-réparation du boot, sauvegarde/restauration des réglages en JSON.

### 🔌 Compatibilité site (à jour = tout fonctionne)
Les fonctions « org » (packs de voix, timers partagés) nécessitent les plugins WordPress récents — zips dans le dossier `wordpress/` du dépôt : Packs de Voix 1.1.2, Timers 1.0.0, Galerie 1.0.0, App Bridge 1.8.0, Présentation 1.1.0, Sync 1.0.0, Réputations 1.1.1.

## 2.0.5

Version initiale de la V2 : HUD 2.0 (widgets drag & drop, clics traversants, fenêtres par groupe), réputations, vaisseaux & loaners (sync depuis le site), télémétrie SDK officielle, Trade Route (UEX), Verse Time, Wikelo, loot trees, SC Miner, timers, Vault, réputations, integration plugins WordPress (App Bridge, Loaners, Réputations, Présentation).
