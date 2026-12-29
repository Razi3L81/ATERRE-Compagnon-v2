# CHANGELOG — ATERRE Compagnon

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
