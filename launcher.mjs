// Lanceur Windows de WorldMap :
//  1. démarre le serveur local en arrière-plan (s'il ne tourne pas déjà) ;
//  2. ouvre l'application dans sa propre fenêtre (Edge ou Chrome en mode application).
// Le serveur s'arrête tout seul quelques minutes après la fermeture de la fenêtre.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.WORLDMAP_PORT ?? 5178);
const url = `http://127.0.0.1:${port}`;
const dataDir = process.env.WORLDMAP_DATA_DIR ?? path.join(process.env.APPDATA ?? path.join(os.homedir(), '.local', 'share'), 'WorldMap');

function showError(message) {
  console.error(message);
  if (process.platform === 'win32') {
    const ps = `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show(${JSON.stringify(message).replace(/\$/g, '`$')}, 'WorldMap', 'OK', 'Error') | Out-Null`;
    spawnSync('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true });
  }
  process.exit(1);
}

async function health() {
  try {
    const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1500) });
    const data = await res.json();
    return data?.app === 'worldmap';
  } catch {
    return false;
  }
}

function findBrowser() {
  const pf = process.env['ProgramFiles'] ?? 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
  const local = process.env.LOCALAPPDATA ?? '';
  const candidates = [
    path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  ];
  return candidates.find((c) => c && fs.existsSync(c));
}

function openWindow() {
  const browser = findBrowser();
  if (browser) {
    spawn(browser, [`--app=${url}`, '--window-size=1440,900', '--start-maximized'], { detached: true, stdio: 'ignore' }).unref();
  } else if (process.platform === 'win32') {
    spawn('cmd.exe', ['/c', 'start', '""', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

if (!(await health())) {
  if (!fs.existsSync(path.join(root, 'dist', 'index.html'))) {
    console.log('Première utilisation : compilation de l\'interface…');
    const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'build'], { cwd: root, stdio: 'inherit', shell: true, windowsHide: true });
    if (r.status !== 0) showError("La compilation de l'interface a échoué. Lancez « npm run build » dans le dossier de WorldMap pour voir le détail.");
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const log = fs.openSync(path.join(dataDir, 'worldmap.log'), 'a');
  const server = spawn(process.execPath, [path.join(root, 'server', 'index.ts')], {
    cwd: root,
    env: { ...process.env, WORLDMAP_AUTO_EXIT: '1', WORLDMAP_PORT: String(port) },
    detached: true,
    windowsHide: true,
    stdio: ['ignore', log, log],
  });
  server.unref();
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    await new Promise((r) => setTimeout(r, 150));
    ready = await health();
  }
  if (!ready) showError(`Le serveur WorldMap n'a pas pu démarrer (port ${port} déjà utilisé ?).\nJournal : ${path.join(dataDir, 'worldmap.log')}`);
}

if (process.env.WORLDMAP_NO_WINDOW !== '1') openWindow();
else console.log(`WorldMap disponible sur ${url}`);
