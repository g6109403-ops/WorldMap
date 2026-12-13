# Installer WorldMap 2.0 sur un PC Windows

WorldMap 2.0 est une application Windows autonome. Sur l'ordinateur où vous l'installez, **il n'y a rien
d'autre à installer** : ni Node.js, ni Python, ni navigateur particulier, ni outil de développement.

| | |
|---|---|
| Fichier | `WorldMap-Setup-2.0.0.exe` (≈ 117 Mo), dans la GitHub Release « WorldMap v2.0 » ou dans ce dossier `release/` |
| Système | Windows 10 ou 11, 64 bits |
| Droits | Aucun droit administrateur requis (installation pour l'utilisateur courant) |
| Espace disque | ≈ 360 Mo pour l'application, plus vos photos et vidéos |
| Internet | Nécessaire uniquement pour les fonds de carte et la recherche d'adresses ; vos données restent sur le PC |

## 1. Installation

1. Copiez `WorldMap-Setup-2.0.0.exe` sur le PC (clé USB, téléchargement depuis la Release GitHub…).
2. Facultatif : vérifiez l'intégrité du fichier. Dans PowerShell :
   `Get-FileHash .\WorldMap-Setup-2.0.0.exe` doit afficher l'empreinte SHA-256 indiquée dans
   `WorldMap-Setup-2.0.0.exe.sha256.txt`.
3. Double-cliquez sur l'installateur.
4. **Avertissement SmartScreen.** L'installateur n'est pas signé par un certificat commercial : Windows peut
   afficher « Windows a protégé votre ordinateur ». Cliquez sur **Informations complémentaires** puis sur
   **Exécuter quand même**. Ce message est normal pour une application personnelle non signée.
5. Choisissez le dossier d'installation (par défaut `%LOCALAPPDATA%\Programs\WorldMap`) puis **Installer**.
6. À la fin, laissez cochée la case de lancement pour ouvrir WorldMap. Des raccourcis **WorldMap** sont créés
   sur le **Bureau** et dans le **menu Démarrer**.

Au premier lancement sur un PC neuf, la carte est vide : importez vos données (voir
[SAUVEGARDE-ET-TRANSFERT.md](SAUVEGARDE-ET-TRANSFERT.md)).

## 2. Où sont stockées les données ?

| Contenu | Emplacement | Effacé par la désinstallation ? |
|---|---|---|
| Lieux, voyages, spots, descriptions, coordonnées GPS, paramètres (base SQLite `worldmap.db`) | `%APPDATA%\WorldMap\` | **Non** |
| Photos et vidéos | `%APPDATA%\WorldMap\media\` | **Non** |
| Sauvegardes automatiques (copie quotidienne, 7 dernières) et sauvegardes de sécurité avant import | `%APPDATA%\WorldMap\backups\` | **Non** |
| Journal de l'application | `%APPDATA%\WorldMap\worldmap.log` | Non |
| Cache de l'affichage (tuiles de carte déjà vues) | `%LOCALAPPDATA%\WorldMap\` | Non (se recrée seul, peut être supprimé) |
| Programme | `%LOCALAPPDATA%\Programs\WorldMap\` (ou le dossier choisi) | Oui |

`%APPDATA%\WorldMap` est **exactement le même dossier qu'en version 1** : sur un PC où la v1 était utilisée,
la v2 retrouve toutes les données existantes sans conversion.

Pour ouvrir ce dossier : **Paramètres → Données et sauvegardes → Ouvrir**, ou tapez `%APPDATA%\WorldMap` dans la
barre d'adresse de l'Explorateur.

## 3. Mise à jour

Lancez simplement le nouvel installateur : il remplace le programme et **ne touche pas** à
`%APPDATA%\WorldMap`. Par précaution, faites une **Sauvegarde complète** avant chaque mise à jour.

## 4. Désinstallation

**Paramètres Windows → Applications → Applications installées → WorldMap → Désinstaller**
(ou « Programmes et fonctionnalités » dans le Panneau de configuration).

La désinstallation supprime le programme et les raccourcis, mais **conserve vos données**
(`%APPDATA%\WorldMap`). Pour tout effacer définitivement, supprimez ensuite ce dossier vous-même, après
avoir vérifié que vous disposez d'une sauvegarde.

## 5. Remplacer la version 1 sur un PC qui l'utilisait déjà

1. Fermez la fenêtre WorldMap v1 (son serveur s'arrête tout seul en quelques minutes).
2. Faites une **Sauvegarde complète** depuis la v1 (sécurité).
3. Installez la v2 : ses raccourcis **remplacent** ceux de la v1 (même nom « WorldMap »).
4. Ouvrez la v2 : vos lieux, voyages et photos sont là.

N'utilisez pas la v1 et la v2 en même temps : elles partagent la même base de données. Le dossier de la v1
(avec `node_modules`) n'est plus nécessaire et peut être conservé ou supprimé : il ne contient pas vos données.

## 6. Problèmes connus et solutions

| Symptôme | Solution |
|---|---|
| « Windows a protégé votre ordinateur » | Informations complémentaires → Exécuter quand même (installateur non signé). |
| Notification Defender « Modification non autorisée bloquée » en enregistrant une sauvegarde | L'« accès contrôlé aux dossiers » de Windows Defender protège Documents, Images, Bureau… Enregistrez la sauvegarde dans **Téléchargements** (proposé par défaut) ou sur une clé USB, ou autorisez WorldMap dans Sécurité Windows → Protection contre les ransomwares → Autoriser une application. |
| Carte partiellement chargée, message « Certaines zones n'ont pas pu être chargées » | Vérifiez la connexion puis cliquez sur **Réessayer** ; la carte se complète aussi d'elle-même au retour du réseau. |
| « Hors connexion » | Vos données restent consultables ; seuls les fonds de carte et la recherche d'adresses attendent le réseau. |
| L'application ne démarre pas | Consultez `%APPDATA%\WorldMap\worldmap.log`. |
| Bouton « Ma position » sans effet | La géolocalisation dépend des services de localisation de Windows et peut ne pas fonctionner ; utilisez la saisie des coordonnées, la recherche ou la position GPS d'une photo. |

Raccourcis clavier de la fenêtre : **F11** plein écran, **F5** ou **Ctrl+R** recharger, **Ctrl+K** recherche.
