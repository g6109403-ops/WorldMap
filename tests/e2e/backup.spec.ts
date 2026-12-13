import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect, place, reload, markers, AppServer, mockNetwork, PNG_1PX } from './fixtures.ts';

async function seed(server: AppServer) {
  const trip = await server.api('POST', '/api/trips', { name: 'Voyage sauvegardé', startDate: '2026-01-01', endDate: '2026-01-05', color: '#00a888' });
  const p1 = await server.api('POST', '/api/places', place({ name: 'Lieu 1', tripId: trip.id, durationHours: 5, favorite: true, notes: 'n1' }));
  await server.api('POST', '/api/places', place({ name: 'Spot 2', category: 'fpv', lat: 20, lng: 60, fpvDifficulty: 2, fpvRisks: ['Arbres'], fpvLastFlight: '2026-02-02' }));
  const fd = new FormData();
  fd.append('file', new Blob([PNG_1PX], { type: 'image/png' }), 'photo.png');
  const res = await fetch(`${server.url}/api/media?placeId=${p1.id}&name=photo.png`, { method: 'POST', body: fd });
  expect(res.status).toBe(201);
  await server.api('PUT', '/api/settings', {
    theme: 'dark',
    markers: { durationSizing: true, scale: 'sqrt', minSize: 14, maxSize: 60, fixedSize: 26, refMaxHours: 336 },
  });
}

test.describe('Sauvegarde et restauration', () => {
  test('export JSON puis import en remplacement : données identiques', async ({ app, server }) => {
    await seed(server);
    await reload(app);
    await app.getByTestId('nav-settings').click();
    const [download] = await Promise.all([app.waitForEvent('download'), app.getByTestId('export-json').click()]);
    expect(download.suggestedFilename()).toMatch(/^worldmap-export-\d{4}-\d{2}-\d{2}\.json$/);
    const file = await download.path();
    const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(exported.places).toHaveLength(2);
    expect(exported.trips).toHaveLength(1);

    // on modifie les données : un lieu supprimé, un intrus ajouté, un lieu renommé
    const current = await server.api('GET', '/api/places');
    const spot = current.find((p: any) => p.name === 'Spot 2');
    await server.api('DELETE', `/api/places/${spot.id}`);
    await server.api('POST', '/api/places', place({ name: 'Intrus' }));
    const lieu1 = current.find((p: any) => p.name === 'Lieu 1');
    await server.api('PUT', `/api/places/${lieu1.id}`, place({ name: 'Renommé', tripId: lieu1.tripId }));
    await reload(app);
    await expect(markers(app)).toHaveCount(2);

    await app.getByTestId('nav-settings').click();
    // fichier nommé .json, comme un export réel enregistré par l'utilisateur
    await app.getByTestId('import-input').setInputFiles({ name: 'worldmap-export.json', mimeType: 'application/json', buffer: fs.readFileSync(file) });
    await expect(app.getByTestId('confirm-dialog')).toContainText('remplacées');
    await app.getByTestId('confirm-ok').click();
    await expect(app.locator('.toast--success')).toContainText('Import réussi : 2 lieux, 1 voyages, 1 médias');

    const after = await server.api('GET', '/api/export');
    expect(after.places).toEqual(exported.places);
    expect(after.trips).toEqual(exported.trips);
    expect(after.settings).toEqual(exported.settings);
    await expect(markers(app)).toHaveCount(2);
    await expect(app.getByText('Intrus')).toHaveCount(0);
  });

  test('sauvegarde complète ZIP restaurée dans une installation vierge (photos comprises)', async ({ app, server, browser }) => {
    await seed(server);
    await reload(app);
    await app.getByTestId('nav-settings').click();
    const [download] = await Promise.all([app.waitForEvent('download'), app.getByTestId('backup-zip').click()]);
    expect(download.suggestedFilename()).toMatch(/\.zip$/);
    const zipPath = await download.path();
    const original = await server.api('GET', '/api/export');

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worldmap-tests', 'restore-'));
    const fresh = new AppServer(dir);
    await fresh.start();
    const page = await browser.newPage();
    try {
      await mockNetwork(page);
      await page.goto(fresh.url);
      await expect(page.locator('.app[data-ready="true"]')).toBeVisible();
      await expect(markers(page)).toHaveCount(0);
      await page.getByTestId('nav-settings').click();
      await page.getByTestId('import-input').setInputFiles(zipPath);
      await page.getByTestId('confirm-ok').click();
      await expect(page.locator('.toast--success')).toContainText('1 médias');
      await expect(markers(page)).toHaveCount(2);

      const restored = await fresh.api('GET', '/api/export');
      expect(restored.places).toEqual(original.places);
      expect(restored.trips).toEqual(original.trips);
      expect(restored.settings).toEqual(original.settings);

      // la photo restaurée s'affiche
      await page.locator('.leaflet-marker-pane .wm-marker--voyage').click();
      await expect(page.getByTestId('gallery-item')).toHaveCount(1);
      await expect.poll(() => page.locator('[data-testid="gallery-item"] img').evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    } finally {
      await page.close();
      await fresh.stop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('un fichier invalide est refusé sans modifier les données', async ({ app, server }) => {
    await seed(server);
    await reload(app);
    await app.getByTestId('nav-settings').click();
    await app.getByTestId('import-input').setInputFiles({ name: 'faux.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"Autre"}') });
    await app.getByTestId('confirm-ok').click();
    await expect(app.locator('.toast--error')).toContainText('Sauvegarde invalide');
    await expect(markers(app)).toHaveCount(2);
  });
});
