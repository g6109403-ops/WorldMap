// Copie l'installateur compilé (out/) dans release/ et calcule son empreinte SHA-256.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const name = `WorldMap-Setup-${pkg.version}.exe`;
const src = path.join(root, 'out', name);
if (!fs.existsSync(src)) throw new Error(`Installateur introuvable : ${src}`);

const releaseDir = path.join(root, 'release');
fs.mkdirSync(releaseDir, { recursive: true });
const dst = path.join(releaseDir, name);
fs.copyFileSync(src, dst);
const hash = createHash('sha256').update(fs.readFileSync(dst)).digest('hex');
fs.writeFileSync(path.join(releaseDir, `${name}.sha256.txt`), `${hash}  ${name}\n`);
console.log(`${dst}\n${(fs.statSync(dst).size / 1024 / 1024).toFixed(1)} Mo  SHA-256 ${hash}`);
