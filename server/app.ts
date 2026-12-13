import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { openDb } from './db.ts';
import { HttpError, Repo } from './repo.ts';
import { placeInputSchema, tripInputSchema, tripPlacesSchema } from './schemas.ts';
import { buildBackupData, cleanupOrphans, importBackup, parseBackupJson, readZipBackup, writeZipBackup } from './backup.ts';
import { createGeocoder } from './geocode.ts';

export const APP_VERSION = '1.0.0';

export interface AppOptions {
  dataDir: string;
  /** Dossier du client compilé (dist). Absent en développement / tests API. */
  staticDir?: string;
  fetchImpl?: typeof fetch;
}

export function createApp(opts: AppOptions) {
  const dataDir = path.resolve(opts.dataDir);
  const mediaDir = path.join(dataDir, 'media');
  const backupsDir = path.join(dataDir, 'backups');
  const tmpDir = path.join(dataDir, 'tmp');
  for (const d of [dataDir, mediaDir, backupsDir, tmpDir]) fs.mkdirSync(d, { recursive: true });
  // Nettoyage des fichiers temporaires d'une session précédente
  for (const f of fs.readdirSync(tmpDir)) fs.rmSync(path.join(tmpDir, f), { recursive: true, force: true });

  const db = openDb(path.join(dataDir, 'worldmap.db'));
  const repo = new Repo(db);
  const geocoder = createGeocoder(opts.fetchImpl);
  let lastHeartbeat = Date.now();

  const app = express();
  app.disable('x-powered-by');
  // L'import lit le corps brut (fichier .json ou .zip) : il ne doit pas passer par le parseur JSON
  const jsonParser = express.json({ limit: '20mb' });
  app.use((req, res, next) => (req.path === '/api/import' ? next() : jsonParser(req, res, next)));

  const removeFiles = (files: string[]) => {
    for (const f of files) fs.rmSync(path.join(mediaDir, path.basename(f)), { force: true });
  };

  // ---------- Santé ----------
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'worldmap', version: APP_VERSION, dataDir });
  });
  app.post('/api/heartbeat', (_req, res) => {
    lastHeartbeat = Date.now();
    res.json({ ok: true });
  });

  // ---------- Lieux ----------
  app.get('/api/places', (_req, res) => {
    res.json(repo.listPlaces());
  });
  app.get('/api/places/:id', (req, res) => {
    const p = repo.getPlace(req.params.id);
    if (!p) throw new HttpError(404, 'Lieu introuvable');
    res.json(p);
  });
  app.post('/api/places', (req, res) => {
    res.status(201).json(repo.createPlace(placeInputSchema.parse(req.body)));
  });
  app.put('/api/places/:id', (req, res) => {
    res.json(repo.updatePlace(req.params.id, placeInputSchema.parse(req.body)));
  });
  app.patch('/api/places/:id/favorite', (req, res) => {
    res.json(repo.setFavorite(req.params.id, !!req.body?.favorite));
  });
  app.delete('/api/places/:id', (req, res) => {
    removeFiles(repo.deletePlace(req.params.id));
    res.status(204).end();
  });

  // ---------- Voyages ----------
  app.get('/api/trips', (_req, res) => {
    res.json(repo.listTrips());
  });
  app.post('/api/trips', (req, res) => {
    res.status(201).json(repo.createTrip(tripInputSchema.parse(req.body)));
  });
  app.put('/api/trips/:id', (req, res) => {
    res.json(repo.updateTrip(req.params.id, tripInputSchema.parse(req.body)));
  });
  app.put('/api/trips/:id/places', (req, res) => {
    repo.setTripPlaces(req.params.id, tripPlacesSchema.parse(req.body).placeIds);
    res.json({ ok: true });
  });
  app.delete('/api/trips/:id', (req, res) => {
    removeFiles(repo.deleteTrip(req.params.id));
    res.status(204).end();
  });

  // ---------- Médias (photos & vidéos) ----------
  const upload = multer({
    storage: multer.diskStorage({
      destination: mediaDir,
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase().replace(/[^.\w]/g, '').slice(0, 8);
        cb(null, `${randomUUID()}${file.fieldname === 'thumb' ? '-thumb' : ''}${ext}`);
      },
    }),
    limits: { fileSize: 4 * 1024 ** 3 },
  });
  app.post('/api/media', upload.fields([{ name: 'file', maxCount: 1 }, { name: 'thumb', maxCount: 1 }]), (req, res) => {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const file = files?.file?.[0];
    const thumb = files?.thumb?.[0];
    const cleanup = () => removeFiles([file?.filename, thumb?.filename].filter(Boolean) as string[]);
    try {
      if (!file) throw new HttpError(400, 'Aucun fichier reçu');
      const kind = file.mimetype.startsWith('image/') ? 'photo' : file.mimetype.startsWith('video/') ? 'video' : null;
      if (!kind) throw new HttpError(400, 'Seules les images et les vidéos sont acceptées');
      const placeId = typeof req.query.placeId === 'string' ? req.query.placeId : null;
      const tripId = typeof req.query.tripId === 'string' ? req.query.tripId : null;
      if (!!placeId === !!tripId) throw new HttpError(400, 'Indiquez un lieu ou un voyage');
      if (placeId && !repo.getPlace(placeId)) throw new HttpError(404, 'Lieu introuvable');
      if (tripId && !repo.getTrip(tripId)) throw new HttpError(404, 'Voyage introuvable');
      const originalName = typeof req.query.name === 'string' ? req.query.name.slice(0, 255) : file.originalname;
      const media = repo.addMedia({
        placeId,
        tripId,
        filename: file.filename,
        thumbFilename: thumb && thumb.mimetype.startsWith('image/') ? thumb.filename : null,
        originalName,
        mime: file.mimetype,
        kind,
        size: file.size,
      });
      if (thumb && !media.thumbFilename) removeFiles([thumb.filename]);
      res.status(201).json(media);
    } catch (err) {
      cleanup();
      throw err;
    }
  });
  app.delete('/api/media/:id', (req, res) => {
    const m = repo.deleteMedia(req.params.id);
    if (!m) throw new HttpError(404, 'Média introuvable');
    removeFiles([m.filename, m.thumbFilename].filter(Boolean) as string[]);
    res.status(204).end();
  });
  app.use('/media', express.static(mediaDir, { immutable: true, maxAge: '365d', fallthrough: false }));

  // ---------- Paramètres ----------
  app.get('/api/settings', (_req, res) => {
    res.json(repo.getSettings());
  });
  app.put('/api/settings', (req, res) => {
    res.json(repo.saveSettings(req.body));
  });

  // ---------- Sauvegarde / restauration ----------
  const day = () => new Date().toISOString().slice(0, 10);
  app.get('/api/export', (_req, res) => {
    res.setHeader('Content-Disposition', `attachment; filename="worldmap-export-${day()}.json"`);
    res.type('application/json').send(JSON.stringify(buildBackupData(repo), null, 2));
  });
  app.get('/api/backup', async (_req, res) => {
    res.setHeader('Content-Disposition', `attachment; filename="worldmap-sauvegarde-${day()}.zip"`);
    res.type('application/zip');
    await writeZipBackup(repo, mediaDir, res);
  });
  app.post('/api/import', async (req, res) => {
    const mode = req.query.mode === 'merge' ? 'merge' : 'replace';
    const id = randomUUID();
    const upload = path.join(tmpDir, `${id}.upload`);
    const staging = path.join(tmpDir, `${id}-media`);
    try {
      await new Promise<void>((resolve, reject) => {
        const out = fs.createWriteStream(upload);
        req.pipe(out);
        out.on('finish', resolve);
        out.on('error', reject);
        req.on('error', reject);
      });
      const fd = fs.openSync(upload, 'r');
      const head = Buffer.alloc(4);
      fs.readSync(fd, head, 0, 4, 0);
      fs.closeSync(fd);
      const isZip = head[0] === 0x50 && head[1] === 0x4b;
      const text = isZip ? await readZipBackup(upload, staging) : fs.readFileSync(upload, 'utf8');
      const data = parseBackupJson(text);
      const summary = await importBackup({ repo, mediaDir, backupsDir, data, mode, stagingDir: isZip ? staging : undefined });
      res.json(summary);
    } finally {
      fs.rmSync(upload, { force: true });
      fs.rmSync(staging, { recursive: true, force: true });
    }
  });
  app.post('/api/maintenance/cleanup', (_req, res) => {
    res.json({ removed: cleanupOrphans(repo, mediaDir) });
  });
  app.post('/api/open-data-dir', (_req, res) => {
    if (process.platform === 'win32') spawn('explorer.exe', [dataDir], { detached: true, stdio: 'ignore' }).unref();
    res.json({ ok: true, dataDir });
  });

  // ---------- Géocodage (proxy Nominatim / OpenStreetMap) ----------
  app.get('/api/geocode/search', async (req, res) => {
    const q = String(req.query.q ?? '').trim();
    if (q.length < 2) return void res.json([]);
    try {
      res.json(await geocoder.search(q.slice(0, 200)));
    } catch (e) {
      throw new HttpError(502, (e as Error).message || 'Recherche indisponible (connexion internet requise)');
    }
  });
  app.get('/api/geocode/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new HttpError(400, 'Coordonnées invalides');
    try {
      res.json(await geocoder.reverse(lat, lng));
    } catch (e) {
      throw new HttpError(502, (e as Error).message || 'Service indisponible');
    }
  });

  app.use('/api', (_req, _res) => {
    throw new HttpError(404, 'Route inconnue');
  });

  // ---------- Client compilé ----------
  if (opts.staticDir && fs.existsSync(opts.staticDir)) {
    const staticDir = opts.staticDir;
    app.use(express.static(staticDir, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  // ---------- Erreurs ----------
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      const issue = err.issues[0];
      return void res.status(400).json({ error: issue.message, field: issue.path.join('.') });
    }
    if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message });
    const e = err as { status?: number; statusCode?: number; message?: string; type?: string };
    const status = e.status ?? e.statusCode;
    if (status && status >= 400 && status < 500) return void res.status(status).json({ error: e.message ?? 'Requête invalide' });
    console.error(err);
    res.status(500).json({ error: 'Erreur interne du serveur' });
  });

  return {
    app,
    repo,
    dataDir,
    mediaDir,
    backupsDir,
    lastHeartbeat: () => lastHeartbeat,
    close: () => db.close(),
  };
}
