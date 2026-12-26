# ATERRE Compagnon 1.5.1 — guide pas à pas

Application Windows (Tauri v2) reliée à https://creazi3l.com/sc-aterre :
Loot · Wikelo's Emporium · Loaners · Verse Time (complet, hors-ligne) · Timers & HUD (overlay) · Prix des vaisseaux · L'agence.

## 1. Installer le plugin WordPress (une seule fois)
1. Zippe le dossier `wordpress/aterre-app-bridge/` (le dossier lui-même doit être à la racine du zip).
2. WordPress → Extensions → Ajouter → Téléverser → active **ATERRE – App Bridge**.
3. Réglages → **ATERRE Compagnon** : coche les modules envoyés à l'app (Loot, Wikelo, Trade Route, SC Miner…), renomme-les, change leur ordre ou ajoute une page web / un lien.
4. Test : ouvre `https://creazi3l.com/sc-aterre/wp-json/aterre/v1/app-config` dans ton navigateur : tu dois voir ton code de parrainage et le calage du hangar.

## 2. Compiler l'application
Dans PowerShell, dans ce dossier :
```
npm install
npm run tauri build
```
Les installeurs apparaissent dans `src-tauri\target\release\bundle\msi\` et `...\nsis\`.
Pour tester sans installer : `npm run tauri dev`.

## 3. Utiliser l'app
- **Trade Route** : module natif (plugin « ATERRE - TRADE ROUTE » actif + token UEX renseigné sur le site). **SC Miner** : ton propre plugin (Where to Mine, Simulateur Raffinerie, Calculateur & Soutes, onglet scminer.rocks) affiché dans l'app via une page épurée du site (`/?aterre_app=miner`, fournie par App Bridge 1.4). Bouton « Ouvrir dans le navigateur » si l'affichage intégré est refusé.
- **Menu** : il vient du site (Réglages → ATERRE Compagnon). Chaque utilisateur peut masquer des modules dans ⚙ Réglages → Général.
- **Loot** : recherche, catégories, fiche détaillée au clic, onglet Localisations (système → planète → lune → lieu).
- **Wikelo** : mêmes onglets/filtres que le site, bouton SCDB = fiche Loot de l'objet.
  Pour synchroniser avec ton compte : « Se connecter au compte ATERRE » → identifiant WordPress + *mot de passe d'application*
  (WordPress → Utilisateurs → Profil → Mots de passe d'application). Il est rangé dans le Gestionnaire d'identification Windows.
- **Timers & HUD** : « Récupérer le calage du site » pour le Hangar exécutif.
- **HUD (overlay)** : lance Star Citizen en **Fenêtré sans bordure** (pas en plein écran exclusif).
  Par défaut `Alt+Maj+A` affiche/masque, `Alt+Maj+L` bascule les clics traversants, `Alt+Maj+M` active le mode « déplacer ».
  Tout est modifiable dans ⚙ Réglages → « HUD & raccourcis » : raccourcis, position libre (glisser-déposer ou coins), taille, opacité.
- **Fermeture** : ⚙ Réglages → Général : « réduire dans la zone de notification » (icône près de l'horloge, l'app reste active) ou « quitter complètement ».
- **Site ATERRE** : à chaque lancement l'app interroge le site ; si un plugin est installé ou mis à jour, ses données locales sont rafraîchies (⚙ Réglages → Site ATERRE).

## HUD : texte et raccourcis
- ⚙ Réglages → HUD : **Taille du texte** (Petit / Normal / Grand), **Texte en gras**, largeur et opacité ; la hauteur de la fenêtre s'adapte au contenu.
- Raccourcis : combinaison avec Ctrl / Alt / Maj / Windows, **ou une touche F1 à F24 seule** (elle n'est alors plus transmise au jeu).
- Deux méthodes de détection tournent en parallèle (raccourci système + lecture du clavier) pour fonctionner pendant que Star Citizen a le focus. Bouton « Diagnostiquer » et « Relancer le Compagnon en administrateur » dans la même page.

## Mises à jour automatiques
L'application vérifie au lancement (réglable : ⚙ Réglages → Général) si une version plus récente est publiée, puis propose « Installer et redémarrer ».
Il faut héberger `latest.json` + l'installeur : procédure complète dans **PUBLIER-LES-MISES-A-JOUR.md** (scripts dans `scripts\`).

## Traduction & cache du jeu
Module **Traduction & Cache** :
- **Traduction** : choisis ton installation de Star Citizen (détectée, ou « Parcourir… » = dossier qui contient `Bin64`, ex. `…\StarCitizen\LIVE`), puis « Installer » sur une source. Le Compagnon télécharge le `global.ini` **directement chez son auteur** (SCEFRA, français enrichi, Dymerz…), l'installe **tel quel** dans `data\Localization\<langue>\` et règle `g_language` dans `user.cfg`. Copies de sauvegarde de `user.cfg` et de tout `global.ini` existant ; « Désinstaller » remet tout comme avant. Vérification des mises à jour par l'empreinte (ETag) de la source.
- **Cache** : liste et supprime les dossiers de `%LOCALAPPDATA%\Star Citizen` (shaders). Refusé si le jeu tourne ; seuls des noms de dossiers directs de cette racine sont acceptés.
- Source anglaise **StarStrings** : texte anglais enrichi (points de réputation des missions, brevets…). La traduction active est mise en évidence et se désinstalle depuis sa carte.
- Les sources sont modifiables côté WordPress : Réglages → ATERRE Compagnon → « Sources de traduction (avancé) » (JSON ; vide = liste intégrée). Respecte la licence de chaque traduction (SCEFRA : CC BY-NC-ND, usage non commercial, aucune modification).
- Ce code est original ; Multitool (AGPL) et Stelliverse ont servi de référence de fonctionnement uniquement.

## Télémétrie du jeu (Star Citizen SDK 5.0.4)
Le module **Télémétrie** lit en local le service officiel du jeu (`127.0.0.1:2942`) : lieu, vaisseau, quantum, contrat suivi, aUEC, et un panneau d'actions (déclenchées uniquement par ton clic).
- Dans le jeu : Options → Comms, FOIP, VR & Head Tracking → « Game Telemetry » = Oui, puis copie la passphrase et colle-la dans le module. Garde « Local Services Access » sur « Local Only ».
- Le HUD affiche lieu / vaisseau / quantum / objectif (réglable) ; Trade Route a un bouton « 🛰 Mon vaisseau actuel ».
- Tes données de jeu ne quittent pas ton PC. Aucune action n'est automatique. La passphrase est dans le Gestionnaire d'identification de Windows.
- Les crates officielles de CIG sont embarquées dans `src-tauri/vendor` (licence « Star Citizen Developer Terms » dans `src-tauri/LICENSE`, modifications listées dans `vendor/VENDORED-CHANGES.md`). L'outil est indépendant et non officiel.
- La compilation télécharge quelques dépendances Rust de plus (tonic, prost) : la première fois, compte ~2 à 4 minutes. Aucun `protoc` à installer.

## Dépannage
- *401 sur la synchro Wikelo* : certains hébergeurs suppriment l'en-tête Authorization. Ajoute dans `.htaccess`, avant `# BEGIN WordPress` :
  `RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]` (la synchro exige HTTPS).
- *Catégories ou liste des lieux vides* : le plugin App Bridge n'est pas actif.
- *Textures VerseTime* : l'app embarque les textures standard ; les textures HD (150 Mo) ne sont pas incluses.

## Licences
Le dossier `public/versetime/` est VerseTime de dydrmr (GPL-3.0, voir `public/versetime/LICENSE`), embarqué avec ses données. Le code de parrainage y a été remplacé par le tien.
