import { _electron as electron, test, expect, type ElectronApplication, type Page } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Tests de l'application de bureau réellement compilée (WorldMap.exe).
 * Chaque test utilise ses propres dossiers temporaires de données : les données réelles
 * (%APPDATA%\WorldMap) ne sont jamais utilisées.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const EXE = process.env.WORLDMAP_EXE ?? path.join(root, 'out', 'win-unpacked', 'WorldMap.exe');
const TILE_HOSTS = /stadiamaps\.com|tile\.openstreetmap\.org|arcgisonline\.com|cartocdn\.com/;
const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
/** PATH minimal : uniquement Windows, sans Node.js ni outils de développement. */
const BARE_PATH = `${process.env.SystemRoot}\\System32;${process.env.SystemRoot}`;

function tempDir(label: string) {
  const base = path.join(os.tmpdir(), 'worldmap-desktop-tests');
  fs.mkdirSync(base, { recursive: true });
  return fs.mkdtempSync(path.join(base, `${label}-`));
}

interface Launched {
  app: ElectronApplication;
  page: Page;
}

async function launch(dataDir: string, opts: { realTiles?: boolean; downloadDir?: string } = {}): Promise<Launched> {
  const env: Record<string, string> = {};
  for (const k of ['SystemRoot', 'windir', 'TEMP', 'TMP', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'ProgramData', 'HOMEDRIVE', 'HOMEPATH', 'USERNAME', 'COMPUTERNAME', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS', 'OS', 'PATHEXT', 'ComSpec']) {
    if (process.env[k]) env[k] = process.env[k]!;
  }
  env.PATH = BARE_PATH;
  env.WORLDMAP_DATA_DIR = dataDir;
  env.WORLDMAP_PROFILE_DIR = `${dataDir}-profil`;
  env.WORLDMAP_NO_MAXIMIZE = '1';
  if (opts.downloadDir) env.WORLDMAP_DOWNLOAD_DIR = opts.downloadDir;
  const app = await electron.launch({ executablePath: EXE, env, timeout: 60_000 });
  if (!opts.realTiles) {
    await app.context().route(TILE_HOSTS, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX }));
  }
  await app.context().route('**/api/geocode/**', (r) => r.fulfill({ json: r.request().url().includes('reverse') ? null : [] }));
  const page = await app.firstWindow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  (page as any).__errors = errors;
  await expect(page.locator('.app[data-ready="true"]')).toBeVisible({ timeout: 30_000 });
  return { app, page };
}

async function close({ app, page }: Launched) {
  expect((page as any).__errors, 'aucune erreur JavaScript').toEqual([]);
  await app.close();
}

const api = <T = any>(page: Page, method: string, url: string, body?: unknown) =>
  page.evaluate(
    async ([m, u, b]) => {
      const res = await fetch(u as string, { method: m as string, headers: b ? { 'Content-Type': 'application/json' } : undefined, body: b ? JSON.stringify(b) : undefined });
      return res.status === 204 ? null : res.json();
    },
    [method, url, body] as const,
  ) as Promise<T>;

const markers = (page: Page) => page.locator('.leaflet-marker-pane .wm-marker[data-place-id]');

function baseTiles(page: Page) {
  return page.evaluate(() => {
    const layer = document.querySelector('.leaflet-tile-pane .leaflet-layer');
    const levels = layer ? [...layer.querySelectorAll<HTMLElement>('.leaflet-tile-container')] : [];
    const current = levels.sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))[0];
    const imgs = current ? [...current.querySelectorAll<HTMLImageElement>('img.leaflet-tile')] : [];
    return { total: imgs.length, loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0 && i.classList.contains('leaflet-tile-loaded')).length };
  });
}

async function expectTilesComplete(page: Page, timeout = 30_000) {
  await expect
    .poll(async () => {
      const s = await baseTiles(page);
      return s.total > 0 && s.loaded === s.total ? 'complet' : `${s.loaded}/${s.total}`;
    }, { timeout })
    .toBe('complet');
}

const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG_1PX });

test.describe('Application de bureau (WorldMap.exe)', () => {
  test.beforeAll(() => {
    expect(fs.existsSync(EXE), `exécutable compilé introuvable : ${EXE}`).toBe(true);
  });

  test('démarre seule, sans Node.js ni outil de développement, avec des données séparées du profil', async () => {
    // Sans Node.js dans le PATH, « node » est introuvable pour l'application
    expect(spawnSync('where', ['node'], { env: { ...process.env, PATH: BARE_PATH } }).status).not.toBe(0);

    const dataDir = tempDir('autonome');
    const l = await launch(dataDir);
    await expect(l.page).toHaveTitle(/WorldMap/);
    const health = await api(l.page, 'GET', '/api/health');
    expect(health.version).toBe('2.0.0');
    expect(path.resolve(health.dataDir).toLowerCase()).toBe(path.resolve(dataDir).toLowerCase());

    const main = await l.app.evaluate(({ app }) => ({
      packaged: app.isPackaged,
      appPath: app.getAppPath(),
      userData: app.getPath('userData'),
      envPath: process.env.PATH,
    }));
    expect(main.packaged).toBe(true);
    expect(main.appPath.toLowerCase()).toContain('app.asar');
    expect(main.envPath).toBe(BARE_PATH);
    // Les fichiers du navigateur intégré ne sont pas mélangés aux données utilisateur
    expect(path.resolve(main.userData).toLowerCase()).toBe(path.resolve(`${dataDir}-profil`).toLowerCase());
    for (const f of ['worldmap.db', 'media', 'backups']) expect(fs.existsSync(path.join(dataDir, f)), f).toBe(true);
    for (const f of ['Local State', 'Cache', 'Preferences']) expect(fs.existsSync(path.join(dataDir, f)), f).toBe(false);

    // Application installée : aucune dépendance externe (tout est dans app.asar)
    const resources = path.join(path.dirname(EXE), 'resources');
    expect(fs.existsSync(path.join(resources, 'app.asar'))).toBe(true);
    expect(fs.existsSync(path.join(resources, 'app'))).toBe(false);

    await expect(l.page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
    await expectTilesComplete(l.page);
    await close(l);
  });

  test('parcours complet : voyage, spot, GPS, photos, description, modification, suppression, redémarrage', async () => {
    const dataDir = tempDir('parcours');
    let l = await launch(dataDir);
    const { page } = l;

    // Voyage
    await page.getByTestId('nav-trips').click();
    await page.getByTestId('new-trip').click();
    await page.getByTestId('trip-name').fill('Alpes en drone');
    await page.getByTestId('trip-destinations').fill('France, Suisse');
    await page.getByTestId('trip-start').fill('2026-07-01');
    await page.getByTestId('trip-end').fill('2026-07-08');
    await page.getByTestId('trip-description').fill('Repérages FPV');
    await page.getByTestId('save-trip').click();
    await expect(page.getByTestId('trip-detail')).toContainText('8 jours');
    await page.getByTestId('nav-dashboard').click();

    // Spot de drone avec coordonnées GPS saisies, photos, description, rattaché au voyage
    await page.getByTestId('add-place').click();
    await page.getByTestId('field-name').fill('Spot du lac');
    await page.getByTestId('field-category-fpv').click();
    await page.getByTestId('field-lat').fill('45.923451');
    await page.getByTestId('field-lng').fill('6.869123');
    await page.getByTestId('field-description').fill('Plongée le long de la falaise');
    await page.getByTestId('field-trip').selectOption({ label: 'Alpes en drone' });
    await page.getByTestId('field-photos').setInputFiles([photo('vue-1.png'), photo('vue-2.png')]);
    await expect(page.getByTestId('pending-thumb')).toHaveCount(2);
    await page.getByTestId('save-place').click();
    await expect(page.getByTestId('detail-name')).toHaveText('Spot du lac');
    // affichage arrondi à 5 décimales (≈ 1 m), valeur enregistrée exacte
    await expect(page.getByTestId('detail-coords')).toContainText('45.92345° N');
    await expect(page.getByTestId('detail-coords')).toContainText('6.86912° E');
    expect((await api(page, 'GET', '/api/places'))[0]).toMatchObject({ lat: 45.923451, lng: 6.869123 });
    await expect(page.getByTestId('gallery-item')).toHaveCount(2);
    await expect(markers(page)).toHaveCount(1);
    await expect(page.locator('.leaflet-marker-pane .wm-marker--fpv')).toHaveCount(1);

    // Modification
    await page.getByTestId('detail-edit').click();
    await page.getByTestId('field-name').fill('Spot du lac (nord)');
    await page.getByTestId('field-description').fill('Plongée le long de la falaise, vent faible le matin');
    await page.getByTestId('save-place').click();
    await expect(page.getByTestId('detail-name')).toHaveText('Spot du lac (nord)');
    await expect(page.getByTestId('detail-description')).toContainText('vent faible');

    // Ajout puis suppression d'un second lieu
    await page.getByTestId('add-place').click();
    await page.getByTestId('field-name').fill('Lieu temporaire');
    await page.getByTestId('field-lat').fill('10');
    await page.getByTestId('field-lng').fill('20');
    await page.getByTestId('save-place').click();
    await expect(markers(page)).toHaveCount(2);
    await page.getByTestId('detail-delete').click();
    await page.getByTestId('confirm-ok').click();
    await expect(markers(page)).toHaveCount(1);

    // Les médias sont référencés par simple nom de fichier (pas de chemin absolu propre à ce PC)
    const places = await api(page, 'GET', '/api/places');
    expect(places).toHaveLength(1);
    for (const m of places[0].media) {
      expect(m.filename).toMatch(/^[\w.-]+$/);
      expect(fs.existsSync(path.join(dataDir, 'media', m.filename))).toBe(true);
    }
    await close(l);

    // Redémarrage complet de l'application : tout est conservé
    l = await launch(dataDir);
    await expect(markers(l.page)).toHaveCount(1);
    await markers(l.page).first().click();
    await expect(l.page.getByTestId('detail-name')).toHaveText('Spot du lac (nord)');
    await expect(l.page.getByTestId('detail-coords')).toContainText('45.92345° N');
    await expect(l.page.getByTestId('place-detail')).toContainText('Alpes en drone');
    await expect(l.page.getByTestId('gallery-item')).toHaveCount(2);
    await expect
      .poll(() => l.page.locator('[data-testid="gallery-item"] img').evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).naturalWidth > 0)))
      .toBe(true);
    const trips = await api(l.page, 'GET', '/api/trips');
    expect(trips.map((t: any) => t.name)).toEqual(['Alpes en drone']);
    await close(l);
  });

  test('sauvegarde complète puis restauration sur un « autre PC » (dossier de données vierge)', async () => {
    const dataA = tempDir('pc-a');
    const downloads = tempDir('telechargements');
    const a = await launch(dataA, { downloadDir: downloads });
    const trip = await api(a.page, 'POST', '/api/trips', { name: 'Islande', startDate: '2026-03-01', endDate: '2026-03-10', color: '#00a888' });
    const created = await api(a.page, 'POST', '/api/places', {
      name: 'Skógafoss', country: 'Islande', region: 'Sud', category: 'paysage', lat: 63.5321, lng: -19.5114,
      description: 'Cascade', visitDate: '2026-03-03', durationHours: 3, notes: '', favorite: true, tripId: trip.id,
      fpvDifficulty: null, fpvSpotType: null, fpvRisks: [], fpvRiskNotes: '', fpvLastFlight: null,
    });
    await a.page.evaluate(async (id) => {
      const bin = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
      const fd = new FormData();
      fd.append('file', new Blob([bin], { type: 'image/png' }), 'cascade.png');
      const res = await fetch(`/api/media?placeId=${id}&name=cascade.png`, { method: 'POST', body: fd });
      if (res.status !== 201) throw new Error(`upload ${res.status}`);
    }, created.id);
    await a.page.reload();
    await expect(a.page.locator('.app[data-ready="true"]')).toBeVisible();

    // Sauvegarde ZIP depuis l'interface (bouton « Sauvegarde complète »)
    await a.page.getByTestId('nav-settings').click();
    await a.page.getByTestId('backup-zip').click();
    await expect.poll(() => fs.readdirSync(downloads).filter((f) => /^worldmap-sauvegarde-.*\.zip$/.test(f)).length, { timeout: 20_000 }).toBe(1);
    const zip = path.join(downloads, fs.readdirSync(downloads).find((f) => f.endsWith('.zip'))!);
    await expect.poll(() => fs.statSync(zip).size).toBeGreaterThan(200);
    await close(a);

    // « Autre PC » : installation neuve, dossier de données vide
    const dataB = tempDir('pc-b');
    const b = await launch(dataB);
    await expect(markers(b.page)).toHaveCount(0);
    await b.page.getByTestId('nav-settings').click();
    await b.page.getByTestId('import-input').setInputFiles(zip);
    await b.page.getByTestId('confirm-ok').click();
    await expect(markers(b.page)).toHaveCount(1, { timeout: 20_000 });
    const places = await api(b.page, 'GET', '/api/places');
    expect(places[0]).toMatchObject({ id: created.id, name: 'Skógafoss', lat: 63.5321, lng: -19.5114, description: 'Cascade', favorite: true, tripId: trip.id });
    expect(places[0].media).toHaveLength(1);
    expect(fs.existsSync(path.join(dataB, 'media', places[0].media[0].filename))).toBe(true);
    await b.page.getByTestId('nav-dashboard').click();
    await markers(b.page).first().click();
    await expect(b.page.getByTestId('gallery-item')).toHaveCount(1);
    await expect
      .poll(() => b.page.locator('[data-testid="gallery-item"] img').evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).naturalWidth > 0)))
      .toBe(true);
    await close(b);
  });

  test('cartographie réelle (internet) : fonds sombre, clair, OpenStreetMap et satellite à plusieurs zooms', async () => {
    test.skip(process.env.WORLDMAP_OFFLINE === '1', 'test nécessitant internet');
    const l = await launch(tempDir('carte-reelle'), { realTiles: true });
    const { page } = l;
    // Tailles des tuiles reçues : un fournisseur qui renvoie une image de substitution
    // (ex. filigrane « clé API requise », statut 200) renvoie toujours la même image.
    let sizes: number[] = [];
    const statuses: number[] = [];
    page.on('response', async (r) => {
      if (!TILE_HOSTS.test(r.url())) return;
      statuses.push(r.status());
      const body = await r.body().catch(() => null);
      if (body) sizes.push(body.length);
    });
    const setView = (lat: number, lng: number, z: number) =>
      page.evaluate(([la, ln, zz]) => (window as any).__worldmap.setView([la, ln], zz, { animate: false }), [lat, lng, z] as const);
    const expectRealTiles = async (label: string) => {
      await expectTilesComplete(page);
      await expect.poll(() => new Set(sizes).size, { message: `${label} : contenus de tuiles variés` }).toBeGreaterThanOrEqual(4);
      sizes = [];
    };
    await expect(page.getByTestId('map')).toHaveAttribute('data-basemap', 'osmDark');
    await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
    for (const [lat, lng, z] of [[48.8584, 2.2945, 15], [35.6595, 139.7005, 18], [-33.8568, 151.2153, 19]] as const) {
      await setView(lat, lng, z);
      await expectRealTiles(`sombre z${z}`);
    }
    await page.getByTestId('nav-settings').click();
    for (const [value, key, zooms] of [['light', 'osmLight', [12]], ['osm', 'osm', [13, 20]], ['satellite', 'satellite', [13, 19]]] as const) {
      await page.getByTestId('setting-basemap').selectOption(value);
      await expect(page.getByTestId('map')).toHaveAttribute('data-basemap', key);
      for (const z of zooms) {
        await setView(45.8326, 6.8652, z);
        await expectRealTiles(`${key} z${z}`);
      }
    }
    expect(statuses.filter((s) => s >= 400), 'aucune tuile refusée par les fournisseurs').toEqual([]);
    await page.getByTestId('setting-basemap').selectOption('auto');
    await close(l);
  });
});
