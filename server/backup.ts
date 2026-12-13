import fs from 'node:fs';
import path from 'node:path';
import { once } from 'node:events';
import type { Writable } from 'node:stream';
import { Zip, ZipPassThrough, Unzip, UnzipInflate, UnzipPassThrough, strToU8, strFromU8 } from 'fflate';
import type { BackupData, ImportSummary, Media, Place, Trip } from '../shared/types.ts';
import { backupSchema } from './schemas.ts';
import { HttpError, type Repo } from './repo.ts';
import { transaction } from './db.ts';

export function buildBackupData(repo: Repo): BackupData {
  return {
    app: 'WorldMap',
    format: 1,
    exportedAt: new Date().toISOString(),
    places: repo.listPlaces(),
    trips: repo.listTrips(),
    settings: repo.getSettings(),
  };
}

function mediaFilesOf(data: BackupData): string[] {
  const files = new Set<string>();
  for (const m of [...data.places.flatMap((p) => p.media), ...data.trips.flatMap((t) => t.media)]) {
    files.add(m.filename);
    if (m.thumbFilename) files.add(m.thumbFilename);
  }
  return [...files];
}

/** Écrit une sauvegarde complète (data.json + dossier media/) au format ZIP, en flux. */
export async function writeZipBackup(repo: Repo, mediaDir: string, out: Writable): Promise<void> {
  const data = buildBackupData(repo);
  let failed: Error | null = null;
  const done = new Promise<void>((resolve, reject) => {
    const zip = new Zip((err, chunk, final) => {
      if (err) return reject(err);
      if (!out.write(chunk)) {
        /* le flux bufferise : acceptable pour un usage local */
      }
      if (final) {
        out.end();
        resolve();
      }
    });
    (async () => {
      const json = new ZipPassThrough('data.json');
      zip.add(json);
      json.push(strToU8(JSON.stringify(data, null, 2)), true);
      for (const name of mediaFilesOf(data)) {
        const file = path.join(mediaDir, name);
        if (!fs.existsSync(file)) continue;
        const entry = new ZipPassThrough(`media/${name}`);
        zip.add(entry);
        for await (const chunk of fs.createReadStream(file)) entry.push(chunk as Uint8Array);
        entry.push(new Uint8Array(0), true);
      }
      zip.end();
    })().catch((e) => {
      failed = e;
      reject(e);
    });
  });
  await done;
  if (failed) throw failed;
  if (!out.writableFinished) await once(out, 'finish').catch(() => undefined);
}

/** Lit une archive ZIP de sauvegarde : renvoie le JSON et dépose les médias dans stagingDir. */
export async function readZipBackup(zipFile: string, stagingDir: string): Promise<string> {
  fs.mkdirSync(stagingDir, { recursive: true });
  let json: Uint8Array[] | null = null;
  let error: Error | null = null;
  const unzip = new Unzip((file) => {
    const name = file.name.replace(/\\/g, '/');
    if (name === 'data.json') {
      json = [];
      file.ondata = (err, chunk) => {
        if (err) error = err;
        else json!.push(chunk);
      };
      file.start();
    } else if (name.startsWith('media/') && !name.endsWith('/')) {
      const base = path.basename(name);
      if (!/^[\w.-]+$/.test(base)) return;
      const fd = fs.openSync(path.join(stagingDir, base), 'w');
      file.ondata = (err, chunk, final) => {
        if (err) error = err;
        else if (chunk.length) fs.writeSync(fd, chunk);
        if (final || err) fs.closeSync(fd);
      };
      file.start();
    }
  });
  unzip.register(UnzipPassThrough);
  unzip.register(UnzipInflate);
  for await (const chunk of fs.createReadStream(zipFile)) unzip.push(chunk as Uint8Array);
  unzip.push(new Uint8Array(0), true);
  if (error) throw error;
  if (!json) throw new HttpError(400, "L'archive ne contient pas de fichier data.json : ce n'est pas une sauvegarde WorldMap.");
  const parts = json as Uint8Array[];
  const total = parts.reduce((n, p) => n + p.length, 0);
  const buf = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    buf.set(p, off);
    off += p.length;
  }
  return strFromU8(buf);
}

export function parseBackupJson(text: string): BackupData {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new HttpError(400, 'Fichier JSON invalide.');
  }
  const res = backupSchema.safeParse(raw);
  if (!res.success) {
    const issue = res.error.issues[0];
    throw new HttpError(400, `Sauvegarde invalide (${issue.path.join('.') || 'racine'} : ${issue.message}).`);
  }
  return res.data as unknown as BackupData;
}

export interface ImportOptions {
  repo: Repo;
  mediaDir: string;
  backupsDir: string;
  data: BackupData;
  mode: 'replace' | 'merge';
  /** Dossier contenant les médias extraits d'une archive ZIP (absent pour un import JSON) */
  stagingDir?: string;
}

export async function importBackup(opts: ImportOptions): Promise<ImportSummary> {
  const { repo, mediaDir, backupsDir, data, mode, stagingDir } = opts;

  // 1. Sauvegarde de sécurité avant toute modification
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safetyFile = path.join(backupsDir, `avant-import-${stamp}.zip`);
  await writeZipBackup(repo, mediaDir, fs.createWriteStream(safetyFile));

  // 2. Placement des médias de l'archive puis filtrage des médias absents
  if (stagingDir && fs.existsSync(stagingDir)) {
    for (const name of fs.readdirSync(stagingDir)) {
      const target = path.join(mediaDir, name);
      if (!fs.existsSync(target)) fs.renameSync(path.join(stagingDir, name), target);
    }
  }
  let missing = 0;
  const keep = (m: Media) => {
    const ok = fs.existsSync(path.join(mediaDir, m.filename));
    if (!ok) missing++;
    return ok;
  };
  const fixThumb = (m: Media): Media =>
    m.thumbFilename && !fs.existsSync(path.join(mediaDir, m.thumbFilename)) ? { ...m, thumbFilename: null } : m;
  const places: Place[] = data.places.map((p) => ({ ...p, media: p.media.filter(keep).map(fixThumb) }));
  const trips: Trip[] = data.trips.map((t) => ({ ...t, media: t.media.filter(keep).map(fixThumb) }));

  // 3. Écriture en base, dans une transaction unique
  transaction(repo.db, () => {
    if (mode === 'replace') {
      repo.clearAll();
      if (data.settings !== undefined) repo.saveSettings(data.settings);
    }
    repo.upsertAll(trips, places);
  });

  // 4. En mode remplacement, suppression des fichiers devenus orphelins
  if (mode === 'replace') cleanupOrphans(repo, mediaDir);

  return {
    mode,
    places: places.length,
    trips: trips.length,
    media: places.reduce((n, p) => n + p.media.length, 0) + trips.reduce((n, t) => n + t.media.length, 0),
    missingMedia: missing,
    safetyBackup: path.basename(safetyFile),
  };
}

export function cleanupOrphans(repo: Repo, mediaDir: string): number {
  const used = repo.allMediaFiles();
  let removed = 0;
  for (const name of fs.readdirSync(mediaDir)) {
    if (!used.has(name)) {
      fs.rmSync(path.join(mediaDir, name), { force: true });
      removed++;
    }
  }
  return removed;
}

/** Copie quotidienne de la base (VACUUM INTO), 7 dernières copies conservées. */
export function dailyDbSnapshot(repo: Repo, backupsDir: string, keep = 7): string | null {
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(backupsDir, `auto-${day}.db`);
  if (fs.existsSync(file)) return null;
  const count = repo.db.prepare('SELECT COUNT(*) AS n FROM places').get() as { n: number };
  if (!count.n) return null;
  repo.db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const autos = fs
    .readdirSync(backupsDir)
    .filter((f) => /^auto-\d{4}-\d{2}-\d{2}\.db$/.test(f))
    .sort()
    .reverse();
  for (const old of autos.slice(keep)) fs.rmSync(path.join(backupsDir, old), { force: true });
  return file;
}
