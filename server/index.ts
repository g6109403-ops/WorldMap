import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { dailyDbSnapshot } from './backup.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function defaultDataDir(): string {
  if (process.env.WORLDMAP_DATA_DIR) return path.resolve(process.env.WORLDMAP_DATA_DIR);
  const base = process.env.APPDATA ?? path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'WorldMap');
}

const port = Number(process.env.WORLDMAP_PORT ?? 5178);
const host = '127.0.0.1';
const staticDir = path.join(root, 'dist');
const ctx = createApp({ dataDir: defaultDataDir(), staticDir: fs.existsSync(staticDir) ? staticDir : undefined });

try {
  const snap = dailyDbSnapshot(ctx.repo, ctx.backupsDir);
  if (snap) console.log(`Sauvegarde automatique : ${snap}`);
} catch (e) {
  console.warn('Sauvegarde automatique impossible :', (e as Error).message);
}

const server = ctx.app.listen(port, host, () => {
  console.log(`WorldMap prêt sur http://${host}:${port}  (données : ${ctx.dataDir})`);
});
server.on('error', (err: NodeJS.ErrnoException) => {
  if (err.code === 'EADDRINUSE') console.error(`Le port ${port} est déjà utilisé : WorldMap est peut-être déjà lancé.`);
  else console.error(err);
  process.exit(1);
});

function shutdown() {
  server.close();
  try {
    ctx.close();
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Mode application : arrêt automatique quand la fenêtre est fermée depuis plusieurs minutes
if (process.env.WORLDMAP_AUTO_EXIT === '1') {
  const IDLE_MS = Number(process.env.WORLDMAP_IDLE_MS ?? 3 * 60 * 1000);
  setInterval(() => {
    if (Date.now() - ctx.lastHeartbeat() > IDLE_MS) {
      console.log('Aucune fenêtre ouverte : arrêt de WorldMap.');
      shutdown();
    }
  }, Math.min(30 * 1000, Math.max(1000, IDLE_MS / 2))).unref();
}
