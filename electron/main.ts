/**
 * WorldMap — application de bureau (Electron).
 *
 * Le serveur local existant (Express + SQLite intégré) tourne dans le processus principal et
 * l'interface est affichée dans une fenêtre dédiée : aucune installation de Node.js, de navigateur
 * ou d'outil de développement n'est nécessaire sur l'ordinateur.
 *
 * Données utilisateur : %APPDATA%\WorldMap (exactement le même dossier que la version 1) —
 *   base SQLite, photos et vidéos, sauvegardes automatiques. Ce dossier n'est jamais touché par
 *   l'installation, la mise à jour ni la désinstallation.
 * Profil du navigateur intégré (cache des tuiles, préférences d'affichage) : %LOCALAPPDATA%\WorldMap.
 *
 * Variables d'environnement (tests, usages avancés) :
 *   WORLDMAP_DATA_DIR     dossier des données
 *   WORLDMAP_PROFILE_DIR  dossier du profil du navigateur intégré
 *   WORLDMAP_PORT         port local préféré (5178 par défaut, le suivant libre sinon)
 *   WORLDMAP_DOWNLOAD_DIR enregistre les téléchargements dans ce dossier sans demander (tests)
 */
import { app, BrowserWindow, dialog, Menu, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { APP_VERSION, createApp } from '../server/app.ts';
import { dailyDbSnapshot } from '../server/backup.ts';

const PREFERRED_PORT = Number(process.env.WORLDMAP_PORT ?? 5178);
const HOST = '127.0.0.1';

const dataDir = path.resolve(process.env.WORLDMAP_DATA_DIR ?? path.join(app.getPath('appData'), 'WorldMap'));
const profileDir = path.resolve(
  process.env.WORLDMAP_PROFILE_DIR ?? path.join(process.env.LOCALAPPDATA ?? app.getPath('appData'), 'WorldMap'),
);

// Le profil Chromium (caches, etc.) ne doit pas se mélanger aux données : sans cela, Electron
// l'écrirait dans %APPDATA%\WorldMap, à côté de la base et des photos.
app.setPath('userData', profileDir);
app.setPath('sessionData', profileDir);
// Cache HTTP plus généreux : les tuiles déjà vues sont réaffichées sans nouvelle requête,
// dans le respect des en-têtes de cache des fournisseurs (aucun téléchargement anticipé).
app.commandLine.appendSwitch('disk-cache-size', String(512 * 1024 * 1024));

// ---------- Journal ----------
fs.mkdirSync(dataDir, { recursive: true });
const logFile = path.join(dataDir, 'worldmap.log');
function log(...args: unknown[]) {
  const line = `[${new Date().toISOString()}] ${args.map((a) => (a instanceof Error ? a.stack ?? a.message : String(a))).join(' ')}\n`;
  try {
    // Le journal est tronqué au-delà de 1 Mo pour ne pas grossir indéfiniment
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 1024 * 1024) fs.writeFileSync(logFile, '');
    fs.appendFileSync(logFile, line);
  } catch {
    /* journal indisponible : sans conséquence */
  }
}
console.log = (...a: unknown[]) => log(...a);
console.warn = (...a: unknown[]) => log('AVERTISSEMENT', ...a);
console.error = (...a: unknown[]) => log('ERREUR', ...a);
process.on('uncaughtException', (e) => log('ERREUR non gérée', e));

// ---------- Une seule instance ----------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;
  let server: Server | null = null;
  let closeData: (() => void) | null = null;

  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  function listen(handler: ReturnType<typeof createApp>['app'], port: number): Promise<Server> {
    return new Promise((resolve, reject) => {
      const s = handler.listen(port, HOST);
      s.once('listening', () => resolve(s));
      s.once('error', reject);
    });
  }

  async function startServer(): Promise<string> {
    const staticDir = path.join(app.getAppPath(), 'dist');
    const ctx = createApp({ dataDir, staticDir });
    closeData = ctx.close;
    try {
      const snap = dailyDbSnapshot(ctx.repo, ctx.backupsDir);
      if (snap) log('Sauvegarde automatique :', snap);
    } catch (e) {
      log('Sauvegarde automatique impossible :', e);
    }
    // Port fixe de préférence (adresse stable), sinon le suivant libre, sinon un port quelconque
    for (const port of [...Array.from({ length: 20 }, (_, i) => PREFERRED_PORT + i), 0]) {
      try {
        server = await listen(ctx.app, port);
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e;
      }
    }
    if (!server) throw new Error('Aucun port local disponible');
    const { port } = server.address() as AddressInfo;
    log(`WorldMap ${APP_VERSION} prêt sur http://${HOST}:${port} (données : ${dataDir})`);
    return `http://${HOST}:${port}`;
  }

  function configureSession(origin: string) {
    const ses = session.defaultSession;
    // Permissions limitées au strict nécessaire
    const allowed = new Set(['geolocation', 'clipboard-sanitized-write', 'fullscreen']);
    ses.setPermissionRequestHandler((_wc, permission, cb) => cb(allowed.has(permission)));
    ses.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));
    // Sauvegardes / exports : boîte « Enregistrer sous » proposant le dossier Téléchargements
    ses.on('will-download', (_e, item) => {
      const forced = process.env.WORLDMAP_DOWNLOAD_DIR;
      if (forced) {
        fs.mkdirSync(forced, { recursive: true });
        item.setSavePath(path.join(forced, item.getFilename()));
        return;
      }
      item.setSaveDialogOptions({
        title: 'Enregistrer',
        defaultPath: path.join(app.getPath('downloads'), item.getFilename()),
      });
    });
    log('Session configurée pour', origin);
  }

  function createWindow(url: string) {
    const origin = new URL(url).origin;
    const iconPath = path.join(app.getAppPath(), 'dist', 'icon.ico');
    mainWindow = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 820,
      minHeight: 560,
      show: false,
      title: 'WorldMap',
      backgroundColor: '#0d0f13',
      icon: fs.existsSync(iconPath) ? iconPath : undefined,
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
      },
    });
    const wc = mainWindow.webContents;
    // Liens externes (attributions, sites des fournisseurs) : navigateur par défaut
    wc.setWindowOpenHandler(({ url: target }) => {
      if (/^https?:\/\//.test(target) && !target.startsWith(origin)) void shell.openExternal(target);
      return { action: 'deny' };
    });
    wc.on('will-navigate', (e, target) => {
      if (!target.startsWith(origin)) {
        e.preventDefault();
        if (/^https?:\/\//.test(target)) void shell.openExternal(target);
      }
    });
    // Raccourcis usuels (la barre de menus est masquée)
    wc.on('before-input-event', (e, input) => {
      if (input.type !== 'keyDown') return;
      const key = input.key.toLowerCase();
      if (key === 'f11') {
        mainWindow?.setFullScreen(!mainWindow.isFullScreen());
        e.preventDefault();
      } else if (key === 'f5' || (input.control && key === 'r')) {
        wc.reload();
        e.preventDefault();
      } else if (input.control && input.shift && key === 'i') {
        wc.toggleDevTools();
        e.preventDefault();
      }
    });
    wc.on('render-process-gone', (_e, details) => {
      log('Processus d’affichage interrompu :', details.reason);
      if (details.reason !== 'clean-exit') wc.reload();
    });
    mainWindow.once('ready-to-show', () => {
      if (process.env.WORLDMAP_NO_MAXIMIZE !== '1') mainWindow?.maximize();
      mainWindow?.show();
    });
    mainWindow.on('closed', () => (mainWindow = null));
    void mainWindow.loadURL(url);
  }

  async function shutdown() {
    await new Promise<void>((resolve) => {
      if (!server) return resolve();
      server.closeAllConnections();
      server.close(() => resolve());
    });
    server = null;
    try {
      closeData?.();
    } catch (e) {
      log('Fermeture de la base :', e);
    }
    closeData = null;
  }

  app.on('window-all-closed', () => {
    void shutdown().finally(() => app.quit());
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    try {
      const url = await startServer();
      configureSession(new URL(url).origin);
      createWindow(url);
    } catch (e) {
      log('Démarrage impossible :', e);
      dialog.showErrorBox(
        'WorldMap',
        `WorldMap n'a pas pu démarrer.\n\n${(e as Error).message}\n\nDossier des données : ${dataDir}\nJournal : ${logFile}`,
      );
      app.exit(1);
    }
  });
}
