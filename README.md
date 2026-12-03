# Kiwi 🥝 — jeux entre potes

Site de jeux multijoueurs dans le navigateur (PC et mobile), sans compte ni installation.

Deux façons de jouer :
- **Chacun son écran** : un joueur crée un salon, les autres le rejoignent avec un code à 4 lettres (ou un lien).
- **Mode Salon** : on ouvre Kiwi sur une TV ou un PC (« Ouvrir sur cet écran », adresse `#/tv`). L'écran affiche un QR code et le jeu en grand ; les téléphones deviennent des manettes. Le premier joueur arrivé (couronne) peut choisir le jeu et lancer depuis son téléphone. Si l'écran se ferme, la partie continue sur les téléphones.

| Jeu | Joueurs | Principe |
|---|---|---|
| Quiz Express | 1 à 10 | Questions chrono, plus tu réponds vite plus tu gagnes de points |
| L'Infiltré | 3 à 10 | Un imposteur a un mot proche des autres : démasquez-le |
| Loup-Garou | 6 à 10 | Nuits (loups, voyante, sorcière) et jours (débat, vote). Rôles : Loup-Garou, Villageois, Voyante, Sorcière, Chasseur |
| Carte Folle | 2 à 8 | Jeu de cartes de défausse (108 cartes, +2, Inversion, Passe, Jokers), « Folle ! » à la dernière carte |
| Gribouille | 2 à 10 | Un joueur dessine, les autres devinent |
| Pile Poil | 1 à 10 | Estimer un nombre (hauteur, année, distance…), le plus proche gagne |
| Même Onde | 2 à 10 | Un guide donne un indice, les autres tournent l'aiguille du cadran vers la cible |
| Loyer Mystère | 1 à 10 | Deviner le loyer d'un logement : vrais logements de la communauté, vrais loyers officiels de Singapour, ou annonces estimées (toujours signalées) |
| Où suis-je ? | 1 à 10 | À la GeoGuessr : lâché quelque part dans le monde dans une photo à 360°, on regarde autour, on avance dans la rue, puis on pose son épingle sur la carte. Avec une clé Google Maps : vrai Google Street View (voir ci-dessous). Sinon photos Mapillary (monde, clé gratuite `MAPILLARY_TOKEN`) ou Panoramax (sans clé, surtout la France) |
| Luxe ou pas Luxe | 2 à 10 | Deux objets qui se ressemblent, un très cher et un pas cher : lequel est le luxe ? Avec le catalogue Kiwi ou les photos de vos propres affaires |
| Patate Chaude | 2 à 12 | Trouver vite un mot contenant la syllabe pour refiler la patate avant qu'elle explose (mots vérifiés dans le Wiktionnaire) |
| 4 à la suite | 2 + public | Duel de jetons, les autres regardent |

À venir : Blind Test.

**NumWorks (expérimental)** : une calculatrice NumWorks peut rejoindre un salon comme un joueur via la page `numworks.html` (appli `kiwi.nwa` + liaison USB/WebUSB, jeux d'origine ; pas Loyer Mystère, Où suis-je ?, Luxe ou pas Luxe ni Patate Chaude). Diagnostic : `usb-test.html`. Détails, protocole KiwiLink et procédure de test : [`numworks/README.md`](numworks/README.md).

## Photos du monde entier pour « Où suis-je ? » (sans carte bancaire)

1. Crée un compte gratuit sur [mapillary.com](https://www.mapillary.com) (e-mail, ou compte Facebook/Meta).
2. Va sur [mapillary.com/dashboard/developers](https://www.mapillary.com/dashboard/developers) → « Register application » (nom : Kiwi, site : l'adresse du site ; coche seulement la lecture « Read »).
3. Copie le **Client Token** (il commence par `MLY|`) et colle-le dans `js/config.js` : `MAPILLARY_TOKEN = 'MLY|…'`.

Le jeu utilise alors la visionneuse officielle Mapillary (navigation à la Street View : flèches au sol, clic pour avancer). Sans clé : Panoramax, surtout la France.

## Google Street View pour « Où suis-je ? » (option, carte bancaire demandée par Google)

1. Sur [console.cloud.google.com](https://console.cloud.google.com), crée un projet, puis active **Maps JavaScript API** (menu « API et services » → « Bibliothèque »).
2. Ajoute un compte de facturation (carte bancaire demandée par Google). Gratuit chaque mois jusqu'à 5 000 panoramas Street View et 10 000 cartes ; une partie consomme environ 1 panorama et 2 cartes par joueur (Kiwi réutilise le même panorama et les mêmes cartes pour toutes les manches).
3. « Identifiants » → « Créer des identifiants » → « Clé API ». Dans la clé : restriction d'application **Sites web** avec `https://cetcofficiel-bit.github.io/*`, et restriction d'API **Maps JavaScript API** seulement.
4. Pour ne jamais payer : « Google Maps Platform » → « Quotas », baisse les quotas par jour de Maps JavaScript API (par exemple 150 par jour), et crée une alerte de budget à 1 € dans « Facturation » → « Budgets et alertes ».
5. Colle la clé dans `js/config.js` : `GOOGLE_MAPS_KEY = 'AIza…'`.

Si la clé est refusée ou si Google ne répond pas, le jeu repasse tout seul sur Mapillary / Panoramax.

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
- Contenu : 330 questions, 85 paires pour L'Infiltré, 126 mots à dessiner. Chaque appareil retient ce qu'il a déjà joué pour éviter les répétitions ; l'ordre des réponses du quiz est mélangé à chaque partie.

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

### Loyer Mystère : logements réels

Trois sources, toujours affichées clairement dans le jeu (badge pendant la manche, source après la révélation) :

| Source | Photos | Loyer | Base légale |
|---|---|---|---|
| Communauté (`loyer.html`) | vraies photos de l'occupant | vrai loyer | consentement du déposant (cases à cocher enregistrées), licence choisie pour chaque photo |
| Partenaire (agence, bailleur…) | ses photos | vrai loyer | accord écrit du partenaire, à noter dans `data_license` |
| Singapour (data.gov.sg, HDB) | aucune | vrai loyer déclaré | Singapore Open Data Licence 1.0, attribution affichée |
| Estimé | façade dessinée | estimation | données publiques (Observatoire LocService), jamais présenté comme réel |

**Modération** (aucune modification de code) : Supabase → Table Editor → `loyer_listings`. Les dépôts arrivent en `pending` ; vérifier les photos (Storage → `loyer-photos/<id>/`), puis passer `status` à `approved` (ou `rejected`). Les signalements arrivent dans `loyer_reports`. Retrait à la demande : supprimer la ligne (les photos liées dans la table sont supprimées en cascade ; effacer aussi le dossier du Storage).

**Ajouter un partenaire** : insérer une ligne dans `loyer_listings` avec `source_type = 'partner'`, `source_name`, `source_url`, `data_license` (ex. « Accord écrit de l'agence X du 12/12/2026 »), `consent_rights = consent_publish = true`, `status = 'approved'`, puis ses photos (Storage + `loyer_photos` avec `author` et `license`).

Règles de sécurité (RLS) : lecture limitée aux logements validés, dépôt anonyme toujours « en attente », photos privées tant que le logement n'est pas validé, aucune modification ni suppression possible côté visiteurs.

## Légal

Pages `legal.html` (mentions légales, confidentialité, crédits et licences) et `loyer.html` (dépôt). Contact : mettre une adresse dans `CONTACT_EMAIL` (`js/config.js`) pour remplacer le lien vers les « issues » GitHub. Polices servies par Bunny Fonts (UE), sans cookie ni mesure d'audience.

## Lancer en local

```
python3 -m http.server 8000
```
puis ouvrir http://localhost:8000
