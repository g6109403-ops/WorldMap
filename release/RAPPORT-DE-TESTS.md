# WorldMap 2.0 — rapport de tests

Date : 13 décembre 2026. Tous les tests ci-dessous ont **réellement été exécutés**. Ceux qui n'ont pas pu
l'être sont listés à la section 6.

## 1. Environnement

| | |
|---|---|
| Système | Windows 11 Famille 10.0.26300, x64 |
| Outils | Node.js 26.15, npm 11.21, TypeScript 7, Vite 8, Vitest 5, Playwright 1.66 (Microsoft Edge), Electron 45.7 (Chromium + Node 24.23), electron-builder 26.18 (NSIS) |
| Données | Données fictives dans des dossiers temporaires. Les données réelles (`%APPDATA%\WorldMap`) n'ont jamais été utilisées par les tests ; une copie de sécurité a été faite avant tout travail. |
| Particularité | L'« accès contrôlé aux dossiers » de Windows Defender empêche `node.exe` d'écrire dans `Documents`. La compilation et les tests ont donc été exécutés dans une copie du projet hors de `Documents` (`C:\Users\<utilisateur>\WorldMap-build`), synchronisée depuis le dépôt. |

## 2. Référence : version 1 avant modification

| Suite | Résultat v1 |
|---|---|
| Typecheck TypeScript | OK |
| Tests unitaires + API (Vitest) | 39 / 39 réussis |
| Tests de bout en bout (Playwright) | 26 / 26 réussis |

Les nouveaux tests de fiabilité cartographique, **exécutés sur le code v1 inchangé**, ont confirmé le
diagnostic : 6 échecs sur 9.

| Test (code v1) | Mesure v1 |
|---|---|
| Satellite au zoom 20 | **0 tuile de fond** affichée (zone vide) |
| Fond de secours sombre au zoom 18 | **0 tuile de fond** affichée (zone vide) |
| Erreurs réseau passagères (2 échecs puis succès) | **30 / 30 tuiles restées cassées** (aucune nouvelle tentative) |
| Coupure puis retour du réseau / bouton Réessayer / indicateur de chargement | Fonctionnalités absentes |
| 3 000 marqueurs : sélection d'un lieu | ≈ 600 ms (toutes les icônes reconstruites) |

## 3. Résultats finaux v2 (code livré)

| Suite | Résultat |
|---|---|
| Typecheck TypeScript (client, serveur, Electron, tests) | OK, 0 erreur |
| Tests unitaires + API (Vitest) | **46 / 46** réussis (39 existants + 7 nouveaux sur les fonds de carte) |
| Tests de bout en bout dans Edge (Playwright) | **35 / 35** réussis (26 existants + 9 de fiabilité cartographique) |
| Tests de l'application compilée `out\win-unpacked\WorldMap.exe` | **4 / 4** réussis |
| Mêmes tests sur l'application **installée** avec l'installateur livré | **4 / 4** réussis |

### 3.1 Tests cartographiques (tuiles simulées, échecs contrôlés)

| Test | Résultat |
|---|---|
| Zoom au-delà de la résolution native (satellite, zoom 20) : le fond reste affiché | Réussi |
| Panne du fournisseur principal : bascule sur le fond de secours, aucune zone vide aux zooms 12, 16 et 18 | Réussi |
| Chaque tuile échoue 2 fois (erreur 503 puis coupure) : la carte se complète, 4 essais au maximum par tuile | Réussi |
| Coupure prolongée : l'indicateur signale le problème, puis la carte se complète seule au retour du réseau | Réussi |
| Serveur en erreur 500 : l'indicateur propose « Réessayer », le bouton relance et complète la carte | Réussi |
| Zone lente (2,5 s par tuile) : indicateur « Chargement de la carte… » visible, puis masqué | Réussi |
| 12 zooms molette rapides, 6 glisser-déposer, 6 dézooms : aucune zone bloquée, 0 requête simultanée en double pour une même tuile | Réussi (390 requêtes lors de la dernière exécution) |
| Zones variées : Paris z13, Tokyo z15, Sydney z11, Reykjavik z9, Fidji (antiméridien) z7, Ushuaïa z12, New York z17 | Réussi |
| 3 000 marqueurs : affichage, 4 changements de vue, sélection d'un lieu | Réussi : chargement ≈ 1,25 s, 4 changements de vue ≈ 140 ms, sélection 290 à 360 ms |

Remarque : le nombre de requêtes lors des zooms rapides varie d'une exécution à l'autre (354 à 609) car la
molette n'est pas déterministe. De plus, l'interception de Playwright désactive le cache HTTP. Aucun
pourcentage de réduction n'est donc revendiqué.

### 3.2 Tests fonctionnels (35 tests E2E + tests de l'exe)
Création de voyage, ajout de lieu et de spot de drone (champs FPV), coordonnées GPS (saisie, collage
« lat, lng », clic sur la carte, recherche d'adresse), photos (plusieurs, affichage réel, visionneuse,
suppression), descriptions et notes, modification, suppression avec confirmation, favoris, filtres, voyages
avec itinéraire, tailles des marqueurs, paramètres persistants, export JSON, sauvegarde ZIP, restauration
sur une installation vierge, refus d'un fichier invalide, persistance après redémarrage : **tous réussis**.

### 3.3 Tests de l'application de bureau (Playwright + Electron, sur l'exe compilé puis installé)

| Test | Résultat |
|---|---|
| Démarre avec un PATH réduit à Windows (aucun Node.js accessible), version 2.0.0, application empaquetée (`app.asar`, aucun `node_modules`), données séparées du profil du navigateur intégré | Réussi |
| Parcours complet dans l'interface : voyage → spot FPV avec GPS (45.923451, 6.869123 enregistrés exactement), 2 photos, description, rattachement au voyage → modification → ajout et suppression d'un second lieu → **fermeture et relance de l'application** → tout est retrouvé, photos affichées | Réussi |
| Sauvegarde complète par le bouton de l'interface (fichier .zip téléchargé), puis restauration dans une **installation vierge** (simulation d'un autre PC) : lieu, voyage, favori, coordonnées et photo identiques | Réussi |
| **Cartographie réelle par internet** : fond sombre (Paris z15, Tokyo z18, Sydney z19), clair z12, OpenStreetMap z13 et z20, satellite z13 et z19. Toutes les tuiles chargées, contenus variés (détecte une image de substitution), aucune tuile refusée | Réussi |

### 3.4 Tests de distribution (installateur `WorldMap-Setup-2.0.0.exe` livré)

| Étape | Résultat |
|---|---|
| Installation silencieuse (`/S`, utilisateur courant, sans droits administrateur) | Code 0. `WorldMap.exe`, désinstalleur, `app.asar` présents (360 Mo installés) |
| Raccourcis | Bureau et menu Démarrer créés, ils pointent vers `WorldMap.exe` |
| Entrée « Programmes et fonctionnalités » | « WorldMap 2.0.0 » avec désinstalleur |
| Application installée : 4 tests de bureau | 4 / 4 réussis |
| Mise à jour 2.0.0 → 2.0.1 (installateur 2.0.1 compilé pour le test, non publié) | Lieu, voyage et photo créés en 2.0.0 retrouvés en 2.0.1 |
| Réinstallation par-dessus (installateur livré) | Données conservées |
| Désinstallation silencieuse | Code 0. Dossier du programme, raccourcis et entrée système supprimés ; données conservées |
| **Données réelles `%APPDATA%\WorldMap`** (empreintes SHA-256 avant / après installation, mise à jour, désinstallation) | **Identiques** |
| Compatibilité : une **copie** des données réelles v1 ouverte par l'exe v2 | 2 lieux chargés et affichés, paramètres repris, 0 erreur JavaScript |

Après ces tests, les raccourcis WorldMap v1 d'origine du Bureau et du menu Démarrer ont été restaurés.

### 3.5 Vérifications visuelles (captures de l'exe compilé, tuiles réelles)
Thème sombre, thème clair avec le panneau Paramètres, satellite au zoom 19,5 : interface et marqueurs
identiques à la v1. **Incident détecté à cette étape** : CARTO, d'abord retenu, renvoyait des tuiles
filigranées « API KEY REQUIRED » avec un statut HTTP 200, invisibles pour les tests automatiques de
l'époque. Le fournisseur a été remplacé et le test de cartographie réelle vérifie désormais que le contenu
des tuiles varie.

## 4. Tests de robustesse répétés
- Test des zooms rapides exécuté 6 fois de suite : 6 / 6 réussis, 0 doublon simultané.
- Tests de l'application de bureau : exécutés sur 3 compilations successives (exe non installé, installé,
  installateur final) : 12 / 12 réussis.

## 5. Commandes pour rejouer les tests

```powershell
npm run typecheck
npm test                 # unitaires + API
npm run test:e2e         # compile l'interface puis 35 tests Playwright
npm run dist:win         # compile l'installateur (out/) et le copie dans release/
npm run test:desktop     # 4 tests de l'exe compilé (WORLDMAP_EXE=… pour tester une version installée)
```

## 6. Ce qui n'a PAS pu être testé

| Test | Raison | Couverture partielle |
|---|---|---|
| Installation sur un **Windows vierge** | Windows 11 Famille n'inclut pas Windows Sandbox et aucune machine virtuelle n'était disponible | L'exe a été lancé avec un PATH sans Node.js. L'application n'embarque aucun `node_modules` et ne lance aucun programme externe (sauf l'Explorateur pour « Ouvrir le dossier »). Ce dernier point reste à confirmer sur le second PC. |
| Avertissement **SmartScreen** au premier lancement sur un autre PC | Dépend de la réputation du fichier sur ce PC | Procédure documentée (installateur non signé) |
| Installation **interactive** (assistant graphique) | Les tests automatisés utilisent le mode silencieux `/S` | Même installateur et mêmes actions ; assistant en français configuré |
| Fonds **Stadia** avec une vraie clé API | Aucune clé disponible (création de compte personnelle) | Construction de l'URL et choix du fond testés unitairement |
| Bouton « Ma position » (géolocalisation) dans Electron | Dépend des services de localisation de Windows | Non vérifié. Alternatives disponibles : saisie, recherche, GPS d'une photo |
| Enregistrement d'une sauvegarde dans `Documents` sur un PC avec l'accès contrôlé aux dossiers activé | Non testé | Téléchargements proposé par défaut ; contournement documenté |
| Vraie coupure d'internet de longue durée | Simulée (requêtes interrompues + événement `online`) | Comportement vérifié par simulation |
