# 🗺️ Roadmap — ATERRE Compagnon & Site

> **Avertissement officiel :** parce que Madochi me l'a demandé, voici une belle roadmap
> sur laquelle je ne sais pas quoi mettre.
> Ici, que du sérieux, rien que du sérieux... Enfin... Pas loin : personne ne sait vraiment
> ce qui arrivera dans un projet du dimanche soir… enfin, du mardi soir, là où j'ai écrit ça.
> Les sections « Fait » sont solides (testées, compilées, jurées). Les sections « Prévu »
> sont ce que j'ai envie de faire. La section « Idées » est un aveu.

---

## ✅ Fait depuis la 2.0.7

### Compagnon 2.0.8
- **Module Craft** — catalogue des 1711 blueprints branché sur l'API du site, fiche en
  fenêtre popup avec qualité de fabrication réglable (globale + par pièce), effets
  recalculés en direct, lieux de minage par matériau.
- **File Fabricator** — quantités, bouton « ✕ Supprimer » rouge (révolutionnaire, on admet),
  ressources agrégées sans doublon, compteur synchronisé.
- **Journal de bord** — lecture des game.log fluidifiée (cache incrémental côté Rust),
  plus de fichiers ignorés, plus de minutes d'attente.
- **Bug des sessions fusionnées corrigé** — l'historique de 129 jours est redevenu
  une série de sessions normales. Retour à la normale.
- **Blueprints cliquables** — reçu en jeu → un clic → la fiche Craft s'ouvre. Le journal
  et le catalogue se parlent enfin.

### Site (plugin ATERRE Craft Tool 1.2.5)
- Interface 100 % française, filtres hiérarchiques, qualité avec curseurs live.
- **Bug des doublons de plugins réglé** — les zips ont désormais la bonne structure ;
  la prochaine mise à jour restera une mise à jour, et pas un nouveau plugin né chaque nuit.
- Menu admin renommé, bouton web « ⚒ Fabricateur », bouton « ● Connecté » éliminé
  (il connectait à rien).

### App Bridge 1.8.2
- Modules Journal et Craft enregistrés — pilotables depuis les Réglages WordPress.

### Distribution
- 2.0.8 poussée sur GitLab + GitHub, tag v2.0.8.
- Package MS Store 2.0.8.0 signé, prêt pour le Partner Center.

---

## 🔧 En cours

- Tests terrain de la 2.0.8 (c'est toi, c'est important, c'est écrit dans le contrat).
- Nettoyage des doublons côté WordPress après installation des zips 1.2.5 / 1.8.2.
- Publication MS Store (upload `.msixupload` sur le Partner Center).

---

## 📦 Prévu (envie sérieuse n°1)

### Compagnon
- **Updater en un clic** : `scripts/release.ps1` transformé en vrai workflow
  (build → signature → latest.json → push GitLab) sans mot de passe tapé à la main.
- **Craft hors-ligne** : cache du catalogue sur le disque, pour consulter les recettes
  même quand le site ne répond pas (ce qui arrive toujours, ne me remerciez pas).
- **Notifications HUD** : alerte « matériau manquant pour ta file Fabricator » pendant la session.

### Site
- **Recette favorite / historique Fabricator** côté compte WordPress.
- **Statistiques de minage** : quantités réellement minées vs nécessaires (le fameux
  « il m'en faut 400 SCU de quartz » suivi dans le vrai monde).

---

## 💡 Idées (aveu, repeat)

- Mode « liste de courses minière » : la file Fabricator convertie en itinéraire de minage.
- Comparateur de quality : « si j'mine ce quartz à 800 au lieu de 500, ça change quoi ? »
  (réponse : presque rien, mais on adore calculer).
- Export PDF de la recette pour l'imprimer et la coller au-dessus du poste de fabrication.
- Un fanfare quand la file Fabricator est terminée. Optionnel. Peut-être désactivable.
  Probablement pas.

---

## 🚫 Volontairement exclu (pour l'instant)

- Réécrire le Hub mobile en Svelte. Il fonctionne. On ne touche à pas à ce qui fonctionne.
- Un mode multijoueur. Ce serait bien. Ce n'est pas prévu. Ce n'est pas prévu *du tout*.

---

*Dernière mise à jour : 2 janvier 2027 — roadmap rédigée à la demande de Madochi,
relue par personne d'autre, et approuvée par… enfin, non, pas encore approuvée.*
