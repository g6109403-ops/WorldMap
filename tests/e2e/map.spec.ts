import { test, expect, place, reload, mapState, markers, markerFor, mockNetwork } from './fixtures.ts';

test.describe('Carte interactive', () => {
  test('la carte se charge avec ses tuiles et ses contrôles', async ({ page, server }) => {
    const tiles: string[] = [];
    page.on('request', (r) => /stadiamaps|openstreetmap|arcgisonline|cartocdn/.test(r.url()) && tiles.push(r.url()));
    await mockNetwork(page);
    await page.goto(server.url);
    await expect(page.locator('.app[data-ready="true"]')).toBeVisible();
    await expect(page.locator('.leaflet-container')).toBeVisible();
    await expect(page.locator('.leaflet-tile-loaded').first()).toBeAttached();
    expect(tiles.length).toBeGreaterThan(0);
    await expect(page.locator('.leaflet-control-zoom-in')).toBeVisible();
    await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap');
  });

  test('zoom avant / arrière et déplacement libre', async ({ app }) => {
    await app.getByTestId('nav-dashboard').click(); // ferme le panneau pour libérer la carte
    const z0 = (await mapState(app)).zoom;
    await app.locator('.leaflet-control-zoom-in').click();
    await expect.poll(async () => (await mapState(app)).zoom).toBeGreaterThan(z0);
    const z1 = (await mapState(app)).zoom;
    await app.locator('.leaflet-control-zoom-out').click();
    await expect.poll(async () => (await mapState(app)).zoom).toBeLessThan(z1);

    // molette
    const box = (await app.getByTestId('map').boundingBox())!;
    await app.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const z2 = (await mapState(app)).zoom;
    await app.mouse.wheel(0, -400);
    await expect.poll(async () => (await mapState(app)).zoom).toBeGreaterThan(z2);

    // glisser-déplacer
    const before = (await mapState(app)).center;
    await app.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await app.mouse.down();
    await app.mouse.move(box.x + box.width / 2 - 250, box.y + box.height / 2 + 120, { steps: 12 });
    await app.mouse.up();
    await expect.poll(async () => (await mapState(app)).center[1]).toBeGreaterThan(before[1] + 1);

    // retour à la vue globale
    await app.getByTestId('world-view').click();
    await expect.poll(async () => (await mapState(app)).zoom, { timeout: 5000 }).toBe(2.5);
  });

  test('affiche tous les lieux enregistrés avec un marqueur distinct par catégorie', async ({ app, server }) => {
    const cats = ['voyage', 'fpv', 'paysage', 'touristique', 'autre'];
    for (const [i, category] of cats.entries()) await server.api('POST', '/api/places', place({ name: `P${i}`, category, lat: 40 + i, lng: i * 3 }));
    await reload(app);
    await expect(markers(app)).toHaveCount(5);
    for (const c of cats) await expect(app.locator(`.leaflet-marker-pane .wm-marker--${c}`)).toHaveCount(1);
    const colors = await app
      .locator('.leaflet-marker-pane .wm-marker')
      .evaluateAll((els) => els.map((e) => getComputedStyle(e).getPropertyValue('--c')));
    expect(new Set(colors).size).toBe(5);
    // chaque marqueur porte le pictogramme de sa catégorie
    await expect(app.locator('.leaflet-marker-pane .wm-marker__icon')).toHaveCount(5);
  });

  test('cliquer sur un marqueur ouvre la fiche du lieu', async ({ app, server }) => {
    const p = await server.api('POST', '/api/places', place({ name: 'Mont fictif', country: 'Testland', lat: 46, lng: 7, durationHours: 30 }));
    await reload(app);
    await markerFor(app, p.id).click();
    await expect(app.getByTestId('place-detail')).toBeVisible();
    await expect(app.getByTestId('detail-name')).toHaveText('Mont fictif');
    await expect(app.getByTestId('detail-duration')).toHaveText('1 j 6 h');
    await expect(markerFor(app, p.id)).toHaveClass(/is-selected/);
  });

  test('les filtres masquent et réaffichent les marqueurs', async ({ app, server }) => {
    await server.api('POST', '/api/places', place({ name: 'V1', category: 'voyage', lat: 10, lng: 10, favorite: true }));
    await server.api('POST', '/api/places', place({ name: 'V2', category: 'voyage', lat: 12, lng: 12 }));
    await server.api('POST', '/api/places', place({ name: 'F1', category: 'fpv', lat: 14, lng: 14 }));
    await reload(app);
    await expect(markers(app)).toHaveCount(3);

    await app.getByTestId('filter-button').click();
    await app.getByTestId('filter-cat-voyage').click();
    await expect(markers(app)).toHaveCount(1);
    await expect(app.locator('.leaflet-marker-pane .wm-marker--voyage')).toHaveCount(0);
    await app.getByTestId('filter-cat-voyage').click();
    await expect(markers(app)).toHaveCount(3);

    await app.getByTestId('filter-favorites').check({ force: true });
    await expect(markers(app)).toHaveCount(1);
    await expect(app.getByTestId('active-filters')).toContainText('Favoris');
    await app.getByTestId('filter-favorites').uncheck({ force: true });
    await expect(markers(app)).toHaveCount(3);

    // légende cliquable
    await app.getByTestId('filter-button').click();
    await app.getByTestId('legend-fpv').click();
    await expect(markers(app)).toHaveCount(2);
    await expect(app.getByTestId('visible-count')).toHaveText('2 lieux');

    // le choix des catégories visibles est conservé (paramètre persistant)
    await app.waitForTimeout(500);
    await reload(app);
    await expect(markers(app)).toHaveCount(2);
  });

  test('la recherche retrouve un lieu enregistré et un lieu du monde', async ({ app, server }) => {
    const p = await server.api('POST', '/api/places', place({ name: 'Cascade secrète', country: 'Islande', lat: 64, lng: -19 }));
    await reload(app);
    await app.getByTestId('search-input').fill('cascade');
    await app.getByTestId('search-item-place').first().click();
    await expect(app.getByTestId('detail-name')).toHaveText('Cascade secrète');
    await expect(markerFor(app, p.id)).toHaveClass(/is-selected/);

    await app.getByTestId('search-input').fill('Kyoto');
    await app.getByTestId('search-item-world').first().click();
    await expect(app.locator('.wm-search-pin')).toBeVisible();
    await expect.poll(async () => (await mapState(app)).zoom, { timeout: 5000 }).toBeGreaterThan(8);
    await app.locator('.wm-popup button').click();
    await expect(app.getByTestId('place-form')).toBeVisible();
    await expect(app.getByTestId('field-lat')).toHaveValue('35.0116');
    await expect(app.getByTestId('field-country')).toHaveValue('Japon');
  });
});
