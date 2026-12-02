# Kiwi × NumWorks

Objectif : brancher une NumWorks à un ordinateur ou à un téléphone Android, ouvrir Kiwi, rejoindre un salon et jouer avec les autres **sans taper les coups à la main**. La calculatrice affiche le jeu et lit les touches. L'ordinateur ou le téléphone sert seulement de relais Internet (la « passerelle »).

> **État : expérimental.** Tout ce qui ne touche pas au matériel est écrit et testé : le protocole, la passerelle et l'appli (testée via un simulateur). La liaison USB de la vraie calculatrice **n'a pas encore été essayée** sur une N0120. La section « Tester sur la vraie N0120 » explique comment faire.

## 1. Faisabilité : ce que dit le code d'Epsilon

Analyse du dépôt officiel [`numworks/epsilon`](https://github.com/numworks/epsilon), dernier commit du 12 octobre 2026. Ces sources peuvent différer légèrement d'Epsilon 26.4.0.

| Constat | Où |
|---|---|
| L'API EADK des applis externes n'a **aucune fonction de transfert USB**. `eadk_usb_is_plugged()` est déclarée mais pas implémentée sur la vraie calculatrice (issue #2326). | `epsilon/eadk/include/eadk/eadk.h`, `eadk/src/svc.cpp` |
| Le noyau ne propose que 4 appels système USB : `USB_IS_PLUGGED` (52), `USB_SHOULD_INTERRUPT` (53), `USB_WILL/DID_EXECUTE_DFU`. Aucun ne transfère de données. | `shared/ion/src/device/shared/drivers/svcall.h` |
| En mode normal, la calculatrice n'expose qu'**une interface DFU** (transfert de fichiers), sans endpoint en dehors de l'endpoint 0. | `shared/ion/src/device/shared/usb/calculator.h` |
| L'écran « Calculatrice connectée » (DFU) est déclenché par la boucle d'événements des **applis intégrées** (`AppsContainer::processEvent`, événement `USBEnumeration`). | `epsilon/apps/apps_container.cpp` |
| Une appli `.nwa` est lancée par un **simple appel de fonction** (`appStart()` dans `switchToExternalApp`) : tant qu'elle tourne, cette boucle ne s'exécute pas. Brancher le câble **ne coupe donc pas** une appli externe. | `epsilon/apps/apps_container.cpp` |
| La pile USB d'Epsilon (DFU) est compilée dans l'**espace utilisateur**, pas dans le noyau. Elle pilote directement les registres du contrôleur OTG, par scrutation (0x40040000 sur N0120). | `shared/ion/epsilon.device.mak` (`:-kernel`), `stack/device_otg.cpp`, `include/n0120/config/otg.h` |
| Les applis externes tournent dans ce même contexte non privilégié (le code contient d'ailleurs `// TODO: should we set stricter MPU bounds?`). | `apps_container.cpp` |

**Conclusion.** Rien n'est officiel, mais une appli `.nwa` peut a priori **exposer sa propre interface USB**. Elle reprend la séquence de registres que la pile DFU d'Epsilon utilise déjà, sans modifier le firmware, le bootloader ni le mode examen. Kiwi fait exactement ça avec une interface « vendeur » (classe 0xFF) qui n'utilise que des transferts de contrôle. Ces transferts sont accessibles en WebUSB.

**Ce qui n'est pas vérifiable sans essai.** Le noyau (dossier `core/`) n'est pas publié. Trois choses dépendent de lui :

- **Accès aux registres USB :** s'il interdisait ces registres aux applis externes, la calculatrice redémarrerait (une erreur d'accès redémarre la calculatrice, sans dégât).
- **Interruptions :** il pourrait réagir lui-même aux interruptions du contrôleur USB.
- **Appel « câble branché » :** il pourrait refuser l'appel système 52 à une appli externe.

C'est le rôle de `usb-test.nwa` et du PING/PONG.

Ce que Kiwi **ne fait pas** :

- jamais de commande DFU ni d'écriture en flash pour communiquer ;
- aucune clé Supabase dans l'appli calculatrice, aucune clé `service_role` ;
- pas de modification du bootloader, du système ni du mode examen.

## 2. Architecture

```
NumWorks (kiwi.nwa)  ──USB, KiwiLink──>  PC / Android (numworks.html)  ──Supabase Realtime──>  salon kiwi-ABCD
   écran + touches                         passerelle (bridge.js)                                 hôte Kiwi (PC/TV)
```

- La passerelle apparaît dans le salon comme un joueur : Presence avec `platform: 'numworks'`, `canHost: false` et `supports: ['connect4']`.
- `js/room.js` garde ces champs et n'élit jamais une passerelle comme hôte (sauf si elle est seule). Un joueur NumWorks ne compte que pour les jeux que son appli sait afficher.
- Un coup joué sur la calculatrice suit ce chemin : `PLAYER_ACTION` → passerelle → `act('drop', col)` → l'hôte valide → `state` → passerelle → `GAME_STATE` compact (11 octets de plateau) → écran.
- La passerelle n'envoie jamais le JSON complet du salon à la calculatrice.

## 3. Protocole KiwiLink

Le protocole est indépendant du transport. Il est implémenté deux fois : `protocol.js` (navigateur) et `native/protocol.cpp` (calculatrice).

| Champ | Taille |
|---|---:|
| Signature `K` `L` (0x4B 0x4C) | 2 |
| Version (1) | 1 |
| Type | 1 |
| Séquence | 2 |
| Longueur des données (≤ 480) | 2 |
| Données | variable |
| CRC-16/CCITT-FALSE (sur tout ce qui précède) | 2 |

Les entiers sont petit-boutistes (little-endian). Les chaînes sont en UTF-8, précédées de leur longueur (1 octet).

**Types :**

| Code | Type |
|---|---|
| 0x01 | HELLO |
| 0x02 | JOIN_ROOM |
| 0x03 | LEAVE_ROOM |
| 0x04 | ROOM_STATE |
| 0x05 | PLAYER_ACTION |
| 0x06 | PLAYER_LIST |
| 0x07 | ACK |
| 0x08 | ERROR |
| 0x09 | PING |
| 0x0A | PONG |
| 0x0B | GAME_STATE |
| 0x0C | RESYNC |

**Robustesse :**

- **Trames incomplètes :** le décodeur de flux les reconstitue, et retrouve la signature après un octet corrompu. Une trame dont le CRC est faux est ignorée.
- **Fiabilité :** JOIN_ROOM, LEAVE_ROOM, PLAYER_ACTION et RESYNC sont acquittés (ACK) et renvoyés s'ils se perdent, avec détection des doublons sur les 32 à 64 dernières séquences.
- **États :** ROOM_STATE, GAME_STATE et PLAYER_LIST ne sont pas acquittés. Ils sont renvoyés toutes les 4 s, et c'est le plus récent qui compte (version de l'état).
- **Reconnexion :** un HELLO remet à zéro la détection des doublons, et la calculatrice demande ensuite un RESYNC.
- **Vie du lien :** PING/PONG toutes les 2 s. La liaison est déclarée « muette » après 6 s sans message.
- **Version :** une version de protocole inconnue déclenche une réponse ERROR (code 1).

**GAME_STATE du 4 à la suite** (53 octets avec les noms) :

| Champ | Contenu |
|---|---|
| jeu | 1 = 4 à la suite |
| version | numéro de version de l'état (16 bits) |
| phase | partie, manche finie ou terminé |
| moi | 0, 1 ou spectateur |
| tour, manche, manches à gagner | — |
| victoires | une par joueur |
| gagnant de la manche | — |
| secondes restantes | — |
| plateau | 42 cases sur 2 bits = 11 octets |
| ligne gagnante | 42 bits = 6 octets |
| noms | les deux joueurs |

**Transport USB** (`native/usb_transport.cpp`, `webusb.js`) :

- **Identité :** VID 0x0483, PID 0xA291, bcdDevice **0x4B02**, qui distingue l'appli Kiwi du mode DFU d'Epsilon (0x0120).
- **Interface :** une seule, de classe 0xFF, sous-classe 0x4B, sans autre endpoint que l'endpoint 0.
- **Requêtes vendeur :**
  - `0x4B` : hôte → calculatrice, ≤ 512 octets ;
  - `0x4C` : calculatrice → hôte, octets en attente ;
  - `0x4D` : état du transport (diagnostic).
- **Descripteurs :** BOS WebUSB, et descripteurs Microsoft OS 1.0 pour que Windows installe WinUSB sans pilote.
- **Rythme :** le navigateur interroge la calculatrice environ toutes les 20 ms, et presque en continu quand des données passent.

## 4. Fichiers

| Fichier | Rôle |
|---|---|
| `../numworks.html`, `page.js` | page de connexion (passerelle) |
| `../usb-test.html`, `usb-lab.js` | Kiwi USB Lab : diagnostic WebUSB non destructif + PING/PONG |
| `bridge.js` | liaison calculatrice ↔ Supabase (réutilise `js/room.js`) |
| `webusb.js` | lecture des descripteurs, transport WebUSB |
| `protocol.js` | KiwiLink (navigateur) |
| `mock-transport.js` | transport **simulé** pour les tests (latence, pertes, doublons, découpage) |
| `native/main.cpp`, `ui.cpp`, `connect4.cpp` | appli calculatrice : menus, salon, 4 à la suite |
| `native/protocol.cpp` | KiwiLink (calculatrice), sans allocation dynamique |
| `native/usb_transport.cpp` | transport USB **expérimental** |
| `native/eadk_glue.cpp`, `eadk_lite.h` | appels système (mêmes numéros que l'EADK officiel) |
| `native/usb_test_main.cpp` | appli de diagnostic `usb-test.nwa` |
| `native/sim/host_sim.cpp` | simulateur de l'appli sur ordinateur (tests) |
| `dist/n0120/*.nwa`, `dist/n0110/*.nwa` | applis compilées, prêtes à installer |

## 5. Compiler et tester

```sh
cd numworks/native
make                 # N0120 : build/n0120/kiwi.nwa, usb-test.nwa et hello.nwa (clang)
make dist            # les deux modèles, copiés dans numworks/dist/
make MODEL=n0110     # pour N0110 / N0115
make TOOLCHAIN=gcc   # avec arm-none-eabi-gcc
make check           # structure des .nwa (sections, icône, symboles)
make host-test sim   # tests du protocole C++ et simulateur
tools/simulate_install.sh /chemin/epsilon build/n0120/kiwi.nwa   # refait l'édition de liens du site NumWorks
node ../tests/protocol.test.mjs   # 30 tests JS + tests croisés JS ↔ C++
```

Tests automatiques déjà passés ici :

- 30 tests du protocole, dont des tests croisés qui vérifient que le C++ et le JS produisent et lisent les mêmes octets ;
- le lien fiable avec 30 % de pertes et 20 % de doublons ;
- l'édition de liens d'installation des `.nwa` avec l'`eadk.o` officiel recompilé ;
- une **partie complète simulée** : l'appli calculatrice compilée pour l'ordinateur tape le code du salon, joue au 4 à la suite contre un joueur PC à travers la passerelle et un salon Kiwi, puis quitte. Le câble USB y est remplacé par un tuyau.

Le simulateur ne remplace pas l'essai sur la vraie calculatrice.

## 6. Tester sur la vraie N0120

0. Installe d'abord `dist/n0120/hello.nwa` (écran vert « installation OK ») : si même celle-ci ne s'installe pas, le problème vient du format du fichier et pas de l'USB. Dans ce cas, ouvre la console du navigateur (F12) sur la page d'installation et note le message d'erreur.
1. Installe `dist/n0120/usb-test.nwa` sur [my.numworks.com/apps](https://my.numworks.com/apps) (Chrome ou Edge).
2. Lance **USB Lab** sur la calculatrice, **sans câble**. La première partie de l'écran ne touche pas au contrôleur USB : `millis` doit avancer, et l'ID des touches pressées doit s'afficher.
3. Branche le câble à l'ordinateur. La ligne `cable USB (svc 52)` doit passer à 1. Si elle reste à 0, le noyau refuse cet appel système aux applis externes.
4. Appuie sur **OK** pour activer l'USB expérimental, puis ouvre `usb-test.html` et clique sur « Choisir la NumWorks ».
   - **Attendu :** produit « Kiwi Link », version 0x4B02, une interface de classe vendeur.
   - **Si la calculatrice redémarre :** le noyau interdit l'accès au contrôleur USB aux applis externes.
5. « Ouvrir l'interface Kiwi », puis « PING × 20 ». Les PING reçus s'affichent sur la calculatrice et la page indique la latence.
6. Si le PING/PONG marche, installe `dist/n0120/kiwi.nwa`. Lance-le, branche le câble, ouvre `numworks.html`, connecte la calculatrice, rejoins un salon et joue au 4 à la suite.

Toujours lancer l'appli **avant** de brancher le câble. Si la calculatrice est branchée dans le menu, Epsilon passe en mode « Calculatrice connectée ».

**Windows** : si WebUSB ne voit pas l'appareil, vérifie dans le Gestionnaire de périphériques que « Kiwi Link » utilise le pilote WinUSB.

**Linux** : il faut la même règle udev que pour my.numworks.com (`0483:a291`).

**Android** : utilise Chrome et un adaptateur USB-C OTG (câble C-C direct sur la plupart des téléphones).

**iPhone, Safari et Firefox** n'ont pas WebUSB.

## 7. Si l'USB est bloqué : alternatives réalistes

- **Simulateur officiel** (numworks.com/simulator) : il n'a pas d'API qui permette à Kiwi de lire ce qui s'y passe. Ce n'est pas une piste pour jouer avec une vraie calculatrice.
- **Codes et QR codes** : la calculatrice affiche son coup, le téléphone le lit. Ça fonctionne partout (iPhone compris), mais ce n'est pas automatique.

## 8. Variante sans fil (étude, phase 9)

Un ESP32-S3 avec USB OTG pourrait jouer le rôle de la passerelle. En **hôte USB** (TinyUSB), il enverrait les mêmes requêtes vendeur 0x4B/0x4C à la calculatrice, et se connecterait à Supabase Realtime en WebSocket (protocole Phoenix) avec la clé `anon` publique.

**Contraintes :**

- il faut d'abord que le transport USB soit validé sur la calculatrice ;
- l'ESP32 doit fournir le 5 V (VBUS) à la calculatrice, donc il faut une batterie ou une alimentation ;
- la logique de jeu resterait chez l'hôte Kiwi ;
- **un module radio rend la calculatrice interdite aux examens.** Il faut toujours le débrancher avant un examen.
