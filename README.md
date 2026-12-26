# ATERRE Compagnon

**Compagnon Star Citizen de la guilde [ATERRE](https://creazi3l.com/sc-atterre)** — HUD graphique en temps réel, timers de jeu, routes de trading et tableau de bord, dans une seule application Windows légère.

> 🛒 **Téléchargement** : [Microsoft Store](#installation) *(lien à venir — en certification)* · installateur NSIS sur chaque [release](../../releases)

---

![Version](https://img.shields.io/badge/version-2.0.1-blue) ![Plateforme](https://img.shields.io/badge/platform-Windows%2010%2F11-lightgrey) ![Star Citizen](https://img.shields.io/badge/game-Star%20Citizen-ffd23e)

## ✨ Fonctionnalités

### HUD 2.0 graphique
- **16 widgets** déplaçables et redimensionnables : jauges (vitesse, boucliers, énergie), quantum (destination, distance, ETA), armes, alertes, performance, serveur, lieu, juridiction…
- **Profils automatiques** : à pied, en EVA, en vaisseau — les widgets affichés et leur emplacement s'adaptent à ta situation ;
- **Éditeur visuel** (`Alt+Shift+E`) : sélection avec contour vert, aimantation aux bords/centres/voisins, repères d'alignement, anti-superposition ;
- **Un widget = une position par mode** : place-le différemment à pied, en EVA et en vaisseau (« Tous » définit la base partagée) ;
- Thème sombre militaire « **Acier** », clics traversants vers le jeu (F9).

### Timers et suivis
- Hangar exécutif (ouverture/fermeture), Porte du Vault, imprimantes, compboards… ;
- Les compteurs tournent même quand l'app est en arrière-plan ;
- Raccourcis clavier globaux pour tout lancer sans quitter le jeu.

### Routes de trading
- Route guidée **étape par étape** : départ, achat, destination, vente ;
- Un raccourci passe à l'étape suivante directement en jeu.

### Télémétrie 100 % locale
- Connexion au service **local** de Star Citizen (module officiel du jeu, `127.0.0.1`) ;
- **Aucune donnée ne quitte ton PC** — pas de compte, pas de collecte.

## 🖥️ Installation

### Microsoft Store *(recommandé — bientôt disponible)*
L'app est en cours de certification. Une fois publiée, cherche « ATERRE Compagnon » dans le Store : installation et mises à jour entièrement gérées.

### Installateur NSIS
1. Va dans [Releases](../../releases) et télécharge `ATERRE.Compagnon_<version>_x64-setup.exe` ;
2. Installe (aucun droit administrateur requis) ;
3. L'application se lance depuis le menu Démarrer ou l'icône près de l'horloge.

### Depuis les sources
```powershell
git clone https://github.com/Razi3L81/ATERRE-Compagnon-v2.git
cd ATERRE-Compagnon-v2
npm install
npm run tauri dev      # test en direct
npm run tauri build    # installateur NSIS dans src-tauri/target/release/bundle/nsis/
npm run pack:msix      # package Microsoft Store (.msixupload)
```

## ⌨️ Raccourcis (personnalisables dans l'app)

| Action | Par défaut |
|---|---|
| Afficher / masquer le HUD | `Alt+Shift+A` |
| Mode édition du HUD | `Alt+Shift+E` |
| Clics traversants on/off | `Alt+Shift+L` |
| Déplacer le HUD (mode souris) | `Alt+Shift+M` |
| Lancer le timer du Vault | `Alt+Shift+V` |
| Étape suivante de la route | `Alt+Shift+N` |

## 🧩 Écosystème

- **Site ATERRE** : [creazi3l.com/sc-atterre](https://creazi3l.com/sc-atterre) ;
- **Plugin WordPress « ATERRE – App Bridge »** (inclus dans `wordpress/`) : alimente l'app (calage du Hangar, code de parrainage, modules, routes) ;
- **Plugin WordPress « ATERRE – Compagnon (présentation) »** : bloc de présentation + boutons de téléchargement pour ton site.

## 🛠️ Stack

[Tauri v2](https://v2.tauri.app/) (Rust) · TypeScript · Vite · WebView2 — ~15 Mo installé, démarrage instantané, aucune dépendance runtime.

## 📄 Licence & mentions

Code : GPL-2.0-or-later. ATERRE Compagnon est un outil communautaire créé par la guilde ATERRE. Il n'est **ni affilié à, ni approuvé par** Cloud Imperium Games ou Roberts Space Industries. *STAR CITIZEN* est une marque de Cloud Imperium Rights LLC.
