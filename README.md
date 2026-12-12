# 🎲 ScoraDada

Compteur de points pour nos soirées jeux de société, pensé pour le téléphone.

👉 **https://dadada4444.github.io/scoradada/**

Jeux disponibles :

| Jeu | Règles de comptage |
| --- | --- |
| 🏴‍☠️ **Skull King** | Score *Rascal* sur 10 manches. Mise exacte = 10 × n° de manche + bonus ; à un pli près = moitié (bonus compris) ; sinon 0. Bonus : 14 de couleur (+10), 14 noir (+20), sirène capturée par un pirate (+20), pirate capturé par le Skull King (+30), Skull King capturé par une sirène (+40), alliance Butin (+20). |
| 🃏 **Le Barbu** | 6 manches, le plus petit score gagne : plis (5 pts), cœurs (5 pts), têtes (10 pts), dames (20 pts), roi de cœur (50 pts), manche libre. Les totaux incohérents s'affichent en rouge. Quand 52 n'est pas divisible par le nombre de joueurs, on indique ce qu'il y a dans les cartes écartées. |
| 🌙 **Tarot** | Règles officielles FFT, 3 à 5 joueurs (appel au roi à 5). Par donne : (25 + écart) × contrat (Petite ×1, Garde ×2, Garde sans ×4, Garde contre ×6), points à faire selon les bouts (56 / 51 / 41 / 36), petit au bout (10 × contrat), poignée (20 / 30 / 40, au camp gagnant), chelem (+400 / +200 / −200). Le preneur marque ×2 (3 j.), ×3 (4 j.), ×2 avec l'appelé ×1 (5 j.) ou ×4 s'il joue seul. Donnes passées, correction de la dernière donne, fin de partie libre. |
| 7️⃣ **Flip 7** | Par manche : somme des cartes nombre (0 à 12), doublée par le ×2, + modificateurs (+2 à +10), + 15 points pour un Flip 7 (7 cartes nombre différentes) ; 0 point en cas de doublon. Premier à 200 points : la partie s'arrête à la fin de la manche et le plus haut score gagne (manche supplémentaire en cas d'égalité). Vérification des cartes impossibles (ex. deux joueurs avec le +10), correction de la dernière manche. |
| 🚂 **Les Aventuriers du Rail – Europe** | Routes (1, 2, 3, 4, 6, 8 wagons → 1, 2, 4, 7, 15, 21 pts), gares non utilisées (4 pts chacune), missions réussies / ratées, plus long chemin (+10). **Comptage par photo** des routes et des gares (IA), vérification avec les wagons restants. |
| 🎲 **Dice Forge** (+ Rébellion : Déesse ou Titans) | Points de gloire = piste de gloire (0 à 99) + 100 par jeton « 100 » + points des cartes exploit (+ allégeance du module Titans : ajoutée côté loyauté, retirée côté rébellion). 9 manches à 2 ou 4 joueurs, 10 à 3. **Comptage par photo** (1 à 4 photos par joueur : inventaire et cartes exploit), ou total saisi directement ; tableau récapitulatif modifiable avant d’enregistrer. |

Fonctions : gestion des joueurs, tirage au sort du premier donneur puis popup « qui distribue » à chaque manche, partie en cours sauvegardée automatiquement, historique des résultats filtrable par joueur et par jeu, export / import des données.

## 📸 Aventuriers du Rail : compter les routes avec une photo

1. Dans la partie, ouvrir **📸 Compter les routes avec une photo** et choisir la couleur de chaque joueur.
2. Prendre le plateau en photo : **bien de face, bonne lumière, sans flash ni reflet**. Pour plus de netteté, on peut ajouter **jusqu'à 4 photos** qui se chevauchent un peu (ex. moitié gauche puis moitié droite) avant de lancer l'analyse : une route ou une gare vue sur plusieurs photos n'est comptée qu'une fois.
3. L'IA (Gemini, de Google) liste les routes et les gares de chaque couleur ; l'appli calcule les points et affiche un récapitulatif avec les alertes (route de longueur impossible, plus de 45 wagons, plus de 3 gares…).
4. **Pré-remplir** : chaque joueur reçoit sa **liste de routes**, que l'on compare au plateau (✕ pour retirer une route, ➕ pour en ajouter une, classées par ville de départ). L'IA ne peut choisir que parmi les **90 routes officielles de la carte Europe** (`js/games/ttr-map.js`) : une route inventée est écartée. On peut aussi saisir les routes une par une sans photo (« Saisir route par route »). Vérifier ensuite le champ « Wagons qui lui restent », puis saisir les missions et le plus long chemin.

**Clé IA** : il faut sa propre clé API **Google AI Studio** (gratuite : aistudio.google.com → *Get API key*). Elle est saisie dans l'appli (🔑 Clé IA) et reste **uniquement sur le téléphone** : jamais dans ce dépôt public, jamais dans l'export des données. La photo (réduite) est envoyée à l'API Gemini de Google ; il faut une connexion internet. En version gratuite, le nombre de demandes est limité et Google peut utiliser les données envoyées pour améliorer ses produits.

## 📱 Installer sur Android

1. Ouvrir le site avec **Chrome** sur le téléphone.
2. Menu ⋮ → **Ajouter à l'écran d'accueil** → **Installer**.
3. L'appli s'ouvre alors en plein écran, comme une vraie appli, et fonctionne **sans connexion**.

Les données restent **sur le téléphone** (stockage local du navigateur). Pensez à utiliser *Joueurs → Exporter* de temps en temps.

## 🌐 Mise en ligne (GitHub Pages)

Dans le dépôt GitHub : **Settings → Pages → Build and deployment → Source : Deploy from a branch**, branche `main`, dossier `/ (root)`. Le site est ensuite disponible à l'adresse `https://<utilisateur>.github.io/scoradada/`.

## 🛠️ Développement

Aucune compilation : HTML, CSS et JavaScript (modules ES) purs.

```
index.html              page unique
css/style.css           styles + thèmes de chaque jeu
img/*.svg               arrière-plans (cartes, pirates, trains, tarot, flip 7, dés)
js/app.js               navigation et gestion des actions
js/store.js             sauvegarde locale
js/ui.js                composants (compteurs, popups…)
js/pages/               pages Partie, Résultats, Joueurs
js/games/               un fichier par jeu (+ common.js)
sw.js                   mode hors-ligne
tests/                  tests des calculs de points
```

Tester en local : lancer un petit serveur web dans le dossier (par ex. `python -m http.server`) puis ouvrir `http://localhost:8000`.

Tests : `node tests/scoring.test.mjs`

**Ajouter un jeu** : copier un fichier de `js/games/`, l'adapter, puis l'ajouter dans `js/games/index.js` (et dans la liste `ASSETS` de `sw.js`).

Après une modification, incrémenter `VERSION` dans `sw.js` pour que les téléphones récupèrent la nouvelle version.
