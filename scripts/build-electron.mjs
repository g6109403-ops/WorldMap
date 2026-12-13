// Compile le processus principal Electron (electron/main.ts + serveur + dépendances) en un seul fichier.
// L'application installée n'embarque donc aucun dossier node_modules.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

await build({
  entryPoints: [path.join(root, 'electron', 'main.ts')],
  outfile: path.join(root, 'build', 'electron', 'main.cjs'),
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  external: ['electron'],
  minify: true,
  keepNames: true,
  sourcemap: false,
  legalComments: 'none',
  logLevel: 'info',
});
