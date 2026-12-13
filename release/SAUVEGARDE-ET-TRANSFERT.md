# Sauvegarder WorldMap et transférer ses données vers un autre PC

Toutes vos données (voyages, lieux, spots de drone, descriptions, notes, coordonnées GPS, photos, vidéos,
paramètres) sont sur votre ordinateur, dans `%APPDATA%\WorldMap`. Rien n'est envoyé sur internet.

## 1. Les trois types de sauvegarde

| Sauvegarde | Contenu | Usage |
|---|---|---|
| **Sauvegarde complète (.zip)** | Toutes les données **et** tous les fichiers photos / vidéos | **À utiliser pour transférer vers un autre PC** et pour vos sauvegardes régulières |
| Export JSON (.json) | Lieux, voyages, paramètres — **sans** les photos ni les vidéos | Archive légère, lecture par d'autres outils |
| Copies automatiques | Copie quotidienne de la base (`backups\auto-AAAA-MM-JJ.db`, 7 dernières) et copie de sécurité avant chaque import (`backups\avant-import-….zip`) | Filet de sécurité, sans action de votre part |

## 2. Faire une sauvegarde complète

1. Ouvrez WorldMap → **Paramètres** (en bas à gauche) → section **Données et sauvegardes**.
2. Cliquez sur **Sauvegarde complète** (archive .zip).
3. Choisissez où l'enregistrer : le dossier **Téléchargements** est proposé ; une **clé USB** ou un disque
   externe est idéal. Le fichier s'appelle `worldmap-sauvegarde-AAAA-MM-JJ.zip`.

Conseils :
- Gardez au moins une copie **hors de l'ordinateur** (clé USB, disque externe, cloud personnel).
- Faites une sauvegarde complète **avant chaque mise à jour** et après avoir ajouté beaucoup de photos.
- L'archive contient vos paramètres, dont votre clé API Stadia si vous en avez saisi une : ne la partagez pas.

## 3. Transférer vers un autre PC (pas à pas)

**Sur l'ancien PC**
1. Faites une **Sauvegarde complète** (ci-dessus) et copiez le `.zip` sur une clé USB.

**Sur le nouveau PC**
1. Installez WorldMap avec `WorldMap-Setup-2.0.0.exe` (voir [INSTALLATION.md](INSTALLATION.md)).
2. Ouvrez WorldMap → **Paramètres** → **Données et sauvegardes**.
3. Dans **Importer / restaurer**, laissez le mode **Remplacer** (nouveau PC vide).
4. Cliquez sur **Choisir un fichier de sauvegarde…** et sélectionnez le `.zip` sur la clé USB.
5. Confirmez. Un message indique le nombre de lieux, de voyages et de médias importés.

Vos photos sont copiées dans `%APPDATA%\WorldMap\media` du nouveau PC. Les références aux photos sont de
simples noms de fichiers (jamais de chemin du type `C:\Users\…`) : elles fonctionnent sur n'importe quel PC,
quel que soit le nom d'utilisateur Windows.

### Remplacer ou fusionner ?
- **Remplacer** : les données du PC deviennent exactement celles de la sauvegarde. À utiliser sur un PC neuf
  ou pour restaurer une sauvegarde.
- **Fusionner** : ajoute les lieux et voyages de la sauvegarde à ceux déjà présents (un élément qui existe
  déjà, reconnu par son identifiant, est mis à jour). Utile si vous avez saisi des lieux sur deux PC.

Dans les deux cas, une **sauvegarde de sécurité** de l'état actuel est créée automatiquement dans
`%APPDATA%\WorldMap\backups\avant-import-….zip` avant toute modification. Un fichier invalide est refusé sans
rien modifier.

## 4. Restaurer après un problème

- **Depuis une sauvegarde complète** : Paramètres → Importer / restaurer → mode **Remplacer** → choisir le `.zip`.
- **Annuler un import** : restaurez de la même façon le fichier `backups\avant-import-….zip` créé juste avant.
- **Depuis une copie automatique de la base** (`backups\auto-AAAA-MM-JJ.db`), si l'application ne démarre plus :
  1. fermez WorldMap ;
  2. dans `%APPDATA%\WorldMap`, renommez `worldmap.db` en `worldmap.db.ancien` (et supprimez `worldmap.db-wal` /
     `worldmap.db-shm` s'ils existent) ;
  3. copiez `backups\auto-AAAA-MM-JJ.db` dans `%APPDATA%\WorldMap` et renommez la copie `worldmap.db` ;
  4. relancez WorldMap. (Les photos ne sont pas concernées : elles restent dans `media\`.)

## 5. Copie manuelle (alternative)

WorldMap fermé, vous pouvez aussi copier **tout le dossier** `%APPDATA%\WorldMap` vers le même emplacement sur
l'autre PC (après y avoir installé WorldMap et l'avoir fermé). La sauvegarde complète .zip reste la méthode
recommandée : un seul fichier, vérifié à l'import, avec sauvegarde de sécurité automatique.
