# Kiwi 🥝 — jeux entre potes

Site de jeux multijoueurs dans le navigateur (PC et mobile), sans compte ni installation.

Deux façons de jouer :
- **Chacun son écran** : un joueur crée un salon, les autres le rejoignent avec un code à 4 lettres (ou un lien).
- **Mode Salon** : on ouvre Kiwi sur une TV ou un PC (« Ouvrir sur cet écran », adresse `#/tv`). L'écran affiche un QR code et le jeu en grand ; les téléphones deviennent des manettes. Le premier joueur arrivé (couronne) peut choisir le jeu et lancer depuis son téléphone. Si l'écran se ferme, la partie continue sur les téléphones.

| Jeu | Joueurs | Principe |
|---|---|---|
| Quiz Express | 1 à 10 | Questions chrono, plus tu réponds vite plus tu gagnes de points |
| Undercover | 3 à 10 | Un imposteur a un mot proche des autres : démasquez-le |
| Loup-Garou | 6 à 10 | Nuits (loups, voyante, sorcière) et jours (débat, vote). Rôles : Loup-Garou, Villageois, Voyante, Sorcière, Chasseur |
| Carte Folle | 2 à 8 | Jeu de cartes de défausse (108 cartes, +2, Inversion, Passe, Jokers), « Folle ! » à la dernière carte |
| Gribouille | 2 à 10 | Un joueur dessine, les autres devinent |
| Pile Poil | 1 à 10 | Estimer un nombre (hauteur, année, distance…), le plus proche gagne |
| Même Onde | 2 à 10 | Un guide donne un indice, les autres tournent l'aiguille du cadran vers la cible |
| 4 à la suite | 2 + public | Duel de jetons, les autres regardent |

À venir : Blind Test.

**NumWorks (expérimental)** : une calculatrice NumWorks peut rejoindre un salon comme un joueur via la page `numworks.html` (appli `kiwi.nwa` + liaison USB/WebUSB, 4 à la suite pour l'instant). Diagnostic : `usb-test.html`. Détails, protocole KiwiLink et procédure de test : [`numworks/README.md`](numworks/README.md).

## Comment ça marche

- **Site statique** (HTML/CSS/JS, aucun build) hébergé sur GitHub Pages.
- **Supabase Realtime** pour les salons : *presence* = liste des joueurs, *broadcast* = état du jeu et actions.
- Le premier joueur arrivé est l'**hôte** : son navigateur fait tourner la logique et diffuse l'état. S'il part, le suivant reprend automatiquement.
- **Supabase Postgres** pour le contenu (questions, paires de mots, mots à dessiner), en lecture seule (RLS).
- Si l'hôte met son téléphone en veille ou change d'appli pendant une partie, il passe la main au joueur suivant (l'hôte est noté dans l'état partagé).
- **Ambiance** : compte à rebours 3-2-1 au lancement de chaque partie (le contenu se charge pendant ce temps), bandeaux animés entre les phases (`splash()` dans chaque jeu).
- **Championnat de la soirée** : chaque partie rapporte 10 / 7 / 5 / 3 points aux 4 premiers et 1 point aux autres participants ; classement cumulé dans le salon, remise à zéro par l'hôte.
- **Mobile** : l'écran ne se met pas en veille dans un salon (Wake Lock), le geste « retour » demande confirmation pendant une partie, bouton Lancer toujours accessible en bas.
- **QR codes** : dans la salle d'attente (cliquer pour l'agrandir) et sur la TV ; bouton « Scanner » sur la page Rejoindre (caméra, Chrome/Android) — sinon l'appareil photo du téléphone ouvre le lien directement.
- **Loup-Garou** : le fond du site passe en nuit étoilée / jour doré, ambiance sonore synthétisée (`js/ambience.js` : vent, grillons, hurlements, oiseaux, cloche, coup de fusil). Pendant la nuit, ceux qui n'agissent pas touchent le ciel pour que personne ne devine qui agit. Règles accessibles à tout moment (bouton « ? »). 1 loup jusqu'à 7 joueurs, 2 à partir de 8, 3 à partir de 10.
- **Carte Folle** : main en éventail, cartes qui volent vers la défausse, choix de couleur des Jokers, bouton « Contre-Folle » pour piéger un joueur qui a oublié d'annoncer sa dernière carte. Sur la TV : table, sièges et fil des actions.
- Navigation façon console : flèches / manette, `Entrée`/`A` valider, `Échap`/`B` retour.
- **Appli installable** (PWA) : `manifest.webmanifest` + `sw.js`. Après une modification des fichiers du site, augmenter `VERSION` dans `sw.js` (et ajouter les nouveaux fichiers à la liste `SHELL`).
- Contenu : 330 questions, 85 paires Undercover, 126 mots à dessiner. Chaque appareil retient ce qu'il a déjà joué pour éviter les répétitions ; l'ordre des réponses du quiz est mélangé à chaque partie.

## Structure

```
index.html
css/style.css
js/app.js            routeur + coque
js/room.js           salon temps réel (hôte, état, actions)
js/games/*.js        un fichier par jeu (start / action / tick / view)
js/views/*.js        pages (accueil, rejoindre, profil, réglages, salon)
js/nav.js            navigation clavier / manette + curseur lumineux
js/sfx.js            sons synthétisés (WebAudio)
```

## Ajouter du contenu

Dans Supabase, tables `quiz_questions`, `word_pairs`, `draw_words`, `number_questions` (Pile Poil) et `spectrums` (Même Onde), éditables depuis le tableau de bord.

## Lancer en local

```
python3 -m http.server 8000
```
puis ouvrir http://localhost:8000
