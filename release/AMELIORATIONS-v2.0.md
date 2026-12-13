# WorldMap 2.0 — résumé des améliorations

Évolution de la version 1 : mêmes fonctionnalités, même interface, mêmes données (`%APPDATA%\WorldMap`),
mais avec une cartographie fiabilisée et une vraie application Windows installable.

## 1. Cartographie

### Causes des zones blanches identifiées (et reproduites par des tests avant correction)

| Problème v1 | Cause | Correction v2 |
|---|---|---|
| Fond **vide** en zoom très proche (satellite au zoom 20, fond de secours au-delà du zoom 16) | Chaque couche de tuiles avait sa propre limite de zoom ; la couche d'étiquettes autorisait le zoom 20, la carte y allait, et le fond, limité à 19 (ou 16), disparaissait | Limite de zoom fixe pour la carte (20) ; au-delà de la résolution native d'un fournisseur, ses tuiles sont **agrandies** au lieu de disparaître |
| Tuiles restant **blanches** après une erreur réseau ou serveur | Leaflet ne retente jamais une tuile en échec | Nouvelles tentatives automatiques (jusqu'à 4 essais, délais croissants et aléatoires 1 s / 2,5 s / 6 s), uniquement pour les tuiles encore affichées |
| Carte bloquée incomplète après une coupure | Aucun mécanisme de reprise | Relance automatique au retour du réseau, lors d'un déplacement (au plus toutes les 20 s) et bouton **Réessayer** |
| Fond de secours rarement activé | Bascule seulement si les 3 premières tuiles échouaient | Bascule après 8 échecs consécutifs sans succès, avec retour au fond choisi quand le réseau revient |
| Aucune indication pendant le chargement | — | Indicateur discret en bas de la carte : « Chargement de la carte… », « Hors connexion… » ou « Certaines zones n'ont pas pu être chargées — Réessayer » |

### Fournisseurs de cartes (conditions d'utilisation)
- **Stadia Maps** (fonds v1) n'autorise l'accès **sans clé** que pour le développement en local. En v2, il
  reste disponible avec une **clé API personnelle gratuite** (Paramètres → Clé API Stadia Maps) : l'apparence
  de la v1 est alors identique.
- **CARTO**, envisagé comme remplaçant, exige désormais lui aussi une clé (tuiles filigranées
  « API KEY REQUIRED »). Ce problème a été détecté par une capture d'écran de l'application compilée, puis
  couvert par un test automatique.
- Fonds par défaut **sans clé** : **OpenStreetMap**, en rendu sombre (thème sombre) ou atténué (thème clair).
  Le rendu est obtenu par un filtre d'affichage, sans modifier les tuiles. Usage personnel léger conforme à
  la politique d'OpenStreetMap : attribution visible, application identifiée, cache HTTP respecté, aucun
  téléchargement en masse. Détail jusqu'au zoom 19.
- **Secours** : Esri Gray Canvas (sombre / clair). **Satellite** : Esri World Imagery (inchangé).

### Fluidité et requêtes
- Pendant un zoom animé, seules les tuiles du niveau final sont demandées (`updateWhenZooming: false`) ;
  davantage de tuiles sont conservées autour de la vue (`keepBuffer: 3`).
- Jamais deux requêtes simultanées pour la même tuile (mesuré par les tests).
- Cache HTTP de l'application porté à 512 Mo : les zones déjà vues se réaffichent sans réseau, dans le
  respect des durées de cache des fournisseurs (pas de pré-téléchargement, interdit par OpenStreetMap).
- **Marqueurs** : seuls les marqueurs réellement modifiés sont redessinés. Avec 3 000 lieux, sélectionner un
  lieu prend 290 à 360 ms, contre ≈ 600 ms en v1, où toutes les icônes étaient reconstruites à chaque
  sélection.

## 2. Application Windows autonome
- **Electron 45** (Chromium + Node 24 intégrés) avec installateur **NSIS** en français : aucun prérequis sur le
  PC (ni Node.js, ni navigateur, ni outil de développement).
- Le serveur existant (Express + SQLite intégré `node:sqlite`) tourne **dans l'application**, sans aucune
  réécriture. Interface, fonctionnalités et données sont inchangées.
- Raccourcis **Bureau** et **menu Démarrer**, entrée dans « Applications installées », **désinstallation
  propre**, choix du dossier d'installation, aucun droit administrateur requis.
- **Données** : `%APPDATA%\WorldMap`, comme en v1, jamais supprimées par la mise à jour ni par la
  désinstallation. Le cache du navigateur intégré est séparé, dans `%LOCALAPPDATA%\WorldMap`.
- Une seule instance à la fois. Liens externes ouverts dans le navigateur par défaut. Sauvegardes proposées
  dans **Téléchargements**. Journal dans `worldmap.log`. Raccourcis F11, F5 / Ctrl+R.
- Version de production optimisée : interface compilée par Vite, processus principal et serveur regroupés
  et minifiés en un seul fichier (esbuild), **aucun `node_modules`** dans l'application (archive de 2,3 Mo
  hors moteur Electron).

## 3. Sauvegarde et transfert
Les fonctions de la v1 (sauvegarde complète .zip avec photos, export JSON, import en remplacement ou fusion,
sauvegarde de sécurité avant import, copie quotidienne de la base) sont conservées. Elles ont été vérifiées
dans l'application compilée, y compris la restauration complète sur une installation vierge, qui simule un
autre PC. Les photos sont référencées par nom de fichier relatif et fonctionnent donc sur n'importe quel PC.
Voir [SAUVEGARDE-ET-TRANSFERT.md](SAUVEGARDE-ET-TRANSFERT.md).

## 4. Autres modifications
- Version 2.0.0 (identifiant du géocodage Nominatim mis à jour).
- Nouveau réglage « Clé API Stadia Maps (facultative) » et description du fond utilisé.
- `.gitignore` complété (compilations, installateurs, rapports de tests, bases et journaux locaux).
- Nouveaux tests : fiabilité cartographique (9), application de bureau compilée (4), fonds de carte (7).
