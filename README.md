# WorldMap – carnet de voyage et carte de spots

Application locale (Windows) pour enregistrer vos voyages, lieux visités et spots de drone FPV
sur une carte interactive du monde. Les données restent sur votre ordinateur.

## Version 2.0 : application Windows à installer (recommandé)

Téléchargez **`WorldMap-Setup-2.0.0.exe`** depuis la GitHub Release **WorldMap v2.0**, puis lancez-le :
aucun prérequis (ni Node.js, ni navigateur, ni outil de développement). Raccourcis Bureau et menu Démarrer,
désinstallation depuis les Paramètres Windows. Les données restent dans `%APPDATA%\WorldMap` (comme en v1).

Documentation de livraison (dossier [`release/`](release/)) :
- [INSTALLATION.md](release/INSTALLATION.md) — installer WorldMap sur un autre PC, mise à jour, désinstallation ;
- [SAUVEGARDE-ET-TRANSFERT.md](release/SAUVEGARDE-ET-TRANSFERT.md) — sauvegarder, restaurer, transférer ses données ;
- [AMELIORATIONS-v2.0.md](release/AMELIORATIONS-v2.0.md) — résumé des améliorations ;
- [RAPPORT-DE-TESTS.md](release/RAPPORT-DE-TESTS.md) — tests effectués.

## Lancement depuis les sources (mode v1, développement)

Prérequis : **Node.js 24 ou plus récent** (testé avec Node 26) et Microsoft Edge ou Google Chrome.

1. Double-cliquez sur **`Installer WorldMap.cmd`**
   (installe les dépendances, compile l'interface et crée les raccourcis Bureau + menu Démarrer).
2. Lancez **WorldMap** depuis le raccourci du Bureau ou du menu Démarrer.

L'application s'ouvre dans sa propre fenêtre (Edge en mode application). Le serveur local
démarre en arrière-plan et s'arrête tout seul environ 3 minutes après la fermeture de la fenêtre.

Installation manuelle équivalente :

```powershell
npm install
npm run build
npm run install-shortcuts   # raccourcis Bureau + menu Démarrer
npm run app                 # lance l'application
```

## Utilisation au quotidien

| Action | Comment |
|---|---|
| Ajouter un lieu | Bouton **Ajouter un lieu**, ou **clic droit** sur la carte |
| Choisir l'emplacement | Coordonnées saisies (ou « lat, lng » collé), **Choisir sur la carte**, recherche d'adresse, position GPS d'une photo ; le repère bleu est déplaçable |
| Rechercher | Barre du haut (**Ctrl+K**) : vos lieux, vos voyages, et n'importe quel lieu du monde |
| Filtrer | Bouton **Filtres** (catégories, voyage, favoris) ou clic sur la légende en bas |
| Voir un voyage | **Mes voyages** → un voyage → **Voir sur la carte** (itinéraire tracé dans l'ordre des visites) |
| Taille des marqueurs | **Paramètres → Taille des marqueurs** (selon le temps passé ou fixe, min/max, échelle) |
| Sauvegarder | **Paramètres → Données et sauvegardes** |

## Données et sauvegardes

- Données : `%APPDATA%\WorldMap\` (base SQLite `worldmap.db` + dossier `media\` pour les photos et vidéos).
- **Sauvegarde complète (.zip)** : données + tous les fichiers médias. À conserver sur un autre disque.
- **Export JSON** : lieux, voyages et paramètres (sans les fichiers).
- **Import** : accepte `.zip` ou `.json`, en mode *Remplacer* ou *Fusionner*. Une sauvegarde de sécurité
  (`backups\avant-import-….zip`) est toujours créée avant l'import.
- Copie automatique quotidienne de la base dans `backups\` (7 dernières conservées).

## Internet et fonds de carte

L'application fonctionne hors ligne pour vos données. Les fonds de carte et la recherche d'adresses
(Nominatim / OpenStreetMap) nécessitent une connexion.

- Fonds par défaut (sans clé) : OpenStreetMap en rendu sombre ou atténué selon le thème, OpenStreetMap standard,
  satellite Esri. Secours automatique : Esri Gray Canvas.
- Fonds Stadia Maps « Alidade Smooth » (ceux de la v1) : renseignez votre clé API personnelle gratuite dans
  **Paramètres → Clé API Stadia Maps** (sans clé, Stadia ne tolère que le développement local).
- Les tuiles en échec sont retentées automatiquement, la carte se complète au retour du réseau et un
  indicateur discret signale les chargements ou les erreurs (bouton **Réessayer**).

## Développement

```powershell
npm run dev         # serveur API (port 5178) + interface Vite avec rechargement (http://localhost:5173)
npm run typecheck   # vérification TypeScript
npm test            # tests unitaires + API (Vitest)
npm run test:e2e    # compile puis lance les tests de bout en bout (Playwright, Edge)
npm run test:all    # tout
```

Les tests utilisent uniquement des données fictives dans des dossiers temporaires : ils ne touchent
jamais à `%APPDATA%\WorldMap`. Tuiles et géocodage sont simulés pendant les tests E2E.

Variables d'environnement utiles : `WORLDMAP_DATA_DIR` (dossier des données), `WORLDMAP_PORT` (port, 5178 par défaut).

### Application de bureau (Electron)

```powershell
npm run desktop     # compile l'interface et le processus principal, puis ouvre l'application Electron
npm run dist:win    # typecheck + compilation + installateur NSIS (out/) copié dans release/ avec son SHA-256
npm run test:desktop  # tests Playwright de l'exe compilé (out/win-unpacked) ; WORLDMAP_EXE=… pour une version installée
```

`electron/main.ts` démarre le serveur existant (`server/app.ts`) dans le processus principal et l'affiche dans
une fenêtre. Variables supplémentaires : `WORLDMAP_PROFILE_DIR` (profil du navigateur intégré),
`WORLDMAP_DOWNLOAD_DIR` (téléchargements sans boîte de dialogue, pour les tests), `WORLDMAP_OFFLINE=1`
(ignore le test de cartographie réelle).

> Si l'**accès contrôlé aux dossiers** de Windows Defender est actif, `node.exe` ne peut pas écrire dans
> `Documents` : compilez dans un dossier non protégé (par exemple `C:\Users\<vous>\WorldMap-build`) ou
> autorisez Node.js dans Sécurité Windows.

### Architecture

```
shared/   logique commune : types, catégories, taille des marqueurs, durées, statistiques, paramètres
server/   Node.js + Express, SQLite intégré (node:sqlite), médias sur disque, sauvegardes ZIP, proxy de géocodage
client/   React + TypeScript + Leaflet (Vite), état global Zustand ; lib/tiles.ts : tuiles avec nouvelles tentatives
electron/ application de bureau (fenêtre + serveur intégré)
tests/    unit/ (Vitest), api/ (Vitest + serveur réel), e2e/ (Playwright), desktop/ (Playwright + Electron)
release/  documentation de livraison (l'installateur est publié dans la GitHub Release)
```
