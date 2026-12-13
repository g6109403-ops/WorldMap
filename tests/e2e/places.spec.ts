import { test, expect, place, reload, markers, markerFor, PNG_1PX } from './fixtures.ts';

const photo = (name: string) => ({ name, mimeType: 'image/png', buffer: PNG_1PX });

test.describe('Gestion des lieux', () => {
  test('création complète : clic sur la carte, durée, plusieurs photos', async ({ app, server }) => {
    await app.getByTestId('add-place').click();
    await expect(app.getByTestId('place-form')).toBeVisible();
    await app.getByTestId('field-name').fill('Lac fictif');
    await app.getByTestId('field-category-paysage').click();

    // méthode 2 : clic sur la carte
    await app.getByTestId('pick-on-map').click();
    await expect(app.getByTestId('pick-hint')).toBeVisible();
    const box = (await app.getByTestId('map').boundingBox())!;
    await app.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.45);
    await expect(app.getByTestId('field-lat')).not.toHaveValue('');
    await expect(app.locator('.wm-draft')).toBeVisible();
    // pays / région remplis par géocodage inverse
    await expect(app.getByTestId('field-country')).toHaveValue('Pays inversé');

    await app.getByTestId('field-date').fill('2026-07-14');
    await app.getByTestId('field-duration').fill('3');
    await app.getByTestId('field-duration-unit').selectOption('days');
    await app.getByTestId('field-description').fill('Eau turquoise');
    await app.getByTestId('field-notes').fill('Venir tôt le matin');
    await app.getByTestId('field-photos').setInputFiles([photo('a.png'), photo('b.png'), photo('c.png')]);
    await expect(app.getByTestId('pending-thumb')).toHaveCount(3);
    await app.getByTestId('save-place').click();

    await expect(app.getByTestId('place-detail')).toBeVisible();
    await expect(app.getByTestId('detail-name')).toHaveText('Lac fictif');
    await expect(app.getByTestId('detail-duration')).toHaveText('3 j');
    await expect(app.getByTestId('detail-date')).toHaveText('14 juillet 2026');
    await expect(app.getByTestId('detail-description')).toHaveText('Eau turquoise');
    await expect(app.getByTestId('gallery-item')).toHaveCount(3);
    await expect(markers(app)).toHaveCount(1);
    await expect(app.locator('.leaflet-marker-pane .wm-marker--paysage')).toHaveCount(1);

    // les images s'affichent réellement
    await expect
      .poll(() =>
        app
          .locator('[data-testid="gallery-item"] img')
          .evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0)),
      )
      .toBe(true);

    // visionneuse : agrandissement + navigation
    await app.getByTestId('gallery-item').nth(1).click();
    await expect(app.getByTestId('lightbox')).toBeVisible();
    await expect(app.locator('.lightbox__count')).toHaveText('2 / 3');
    await app.keyboard.press('ArrowRight');
    await expect(app.locator('.lightbox__count')).toHaveText('3 / 3');
    await app.keyboard.press('Escape');
    await expect(app.getByTestId('lightbox')).toBeHidden();

    const saved = (await server.api('GET', '/api/places'))[0];
    expect(saved.media).toHaveLength(3);
    expect(saved.durationHours).toBe(72);
    expect(saved.country).toBe('Pays inversé');
  });

  test('méthode 1 : saisie manuelle des coordonnées (enregistrées exactement)', async ({ app, server }) => {
    await app.getByTestId('add-place').click();
    await app.getByTestId('field-name').fill('Coordonnées précises');
    await app.getByTestId('field-lat').fill('-33,856784');
    await app.getByTestId('field-lng').fill('151.215297');
    await app.getByTestId('save-place').click();
    await expect(app.getByTestId('place-detail')).toBeVisible();
    const [p] = await server.api('GET', '/api/places');
    expect(p.lat).toBe(-33.856784);
    expect(p.lng).toBe(151.215297);
    await expect(app.getByTestId('detail-coords')).toHaveText('33.85678° S, 151.21530° E');
  });

  test('coller « lat, lng » dans un champ remplit les deux coordonnées', async ({ app }) => {
    await app.getByTestId('add-place').click();
    await app.getByTestId('field-lat').fill('48.8584, 2.2945');
    await expect(app.getByTestId('field-lat')).toHaveValue('48.8584');
    await expect(app.getByTestId('field-lng')).toHaveValue('2.2945');
  });

  test("méthode 3 : recherche d'adresse pour récupérer les coordonnées", async ({ app, server }) => {
    await app.getByTestId('add-place').click();
    await app.getByTestId('field-location-search').fill('Temple Kinkaku');
    await app.getByTestId('loc-result').first().click();
    await expect(app.getByTestId('field-lat')).toHaveValue('35.0116');
    await expect(app.getByTestId('field-lng')).toHaveValue('135.7681');
    await expect(app.getByTestId('field-name')).toHaveValue('Temple Kinkaku (centre)');
    await expect(app.getByTestId('field-country')).toHaveValue('Japon');
    await app.getByTestId('save-place').click();
    await expect(app.getByTestId('place-detail')).toBeVisible();
    const [p] = await server.api('GET', '/api/places');
    expect([p.lat, p.lng]).toEqual([35.0116, 135.7681]);
  });

  test('validation : nom et position obligatoires', async ({ app, server }) => {
    await app.getByTestId('add-place').click();
    await app.getByTestId('save-place').click();
    await expect(app.getByText('Donnez un nom à ce lieu')).toBeVisible();
    await expect(app.getByText('Position requise').first()).toBeVisible();
    await app.getByTestId('field-name').fill('X');
    await app.getByTestId('field-lat').fill('123');
    await app.getByTestId('field-lng').fill('5');
    await app.getByTestId('save-place').click();
    await expect(app.getByText('Latitude invalide (entre -90 et 90)')).toBeVisible();
    expect(await server.api('GET', '/api/places')).toHaveLength(0);
  });

  test("modification d'un lieu : la carte et la fiche se mettent à jour", async ({ app, server }) => {
    const p = await server.api('POST', '/api/places', place({ name: 'Avant', lat: 45, lng: 5, durationHours: 2 }));
    await reload(app);
    const sizeBefore = Number(await markerFor(app, p.id).getAttribute('data-size'));
    await markerFor(app, p.id).click();
    await app.getByTestId('detail-edit').click();
    await app.getByTestId('field-name').fill('Après');
    await app.getByTestId('field-duration').fill('2');
    await app.getByTestId('field-duration-unit').selectOption('weeks');
    await app.getByTestId('field-lat').fill('46.5');
    await app.getByTestId('field-category-touristique').click();
    await app.getByTestId('save-place').click();
    await expect(app.getByTestId('detail-name')).toHaveText('Après');
    await expect(app.getByTestId('detail-duration')).toHaveText('2 sem');
    await expect(markerFor(app, p.id)).toHaveClass(/wm-marker--touristique/);
    const sizeAfter = Number(await markerFor(app, p.id).getAttribute('data-size'));
    expect(sizeAfter).toBeGreaterThan(sizeBefore);
    const saved = await server.api('GET', `/api/places/${p.id}`);
    expect(saved.lat).toBe(46.5);
    expect(saved.durationHours).toBe(336);
  });

  test("ajout de photos depuis la fiche et suppression d'une photo", async ({ app, server }) => {
    const p = await server.api('POST', '/api/places', place({ name: 'Galerie' }));
    await reload(app);
    await markerFor(app, p.id).click();
    await app.getByTestId('gallery-input').setInputFiles([photo('1.png'), photo('2.png')]);
    await expect(app.getByTestId('gallery-item')).toHaveCount(2);
    await app.getByTestId('gallery-item').first().click();
    await expect(app.locator('.lightbox__count')).toHaveText('1 / 2');
    await app.locator('.lightbox__actions button[title="Supprimer"]').click();
    await app.getByTestId('confirm-ok').click();
    await expect(app.locator('.lightbox__count')).toHaveText('1 / 1');
    await app.keyboard.press('Escape');
    await expect(app.getByTestId('gallery-item')).toHaveCount(1);
    expect((await server.api('GET', `/api/places/${p.id}`)).media).toHaveLength(1);
  });

  test('suppression avec confirmation (annulable)', async ({ app, server }) => {
    const p = await server.api('POST', '/api/places', place({ name: 'À supprimer' }));
    await reload(app);
    await markerFor(app, p.id).click();
    await app.getByTestId('detail-delete').click();
    await expect(app.getByTestId('confirm-dialog')).toContainText('À supprimer');
    await app.getByTestId('confirm-dialog').getByRole('button', { name: 'Annuler' }).click();
    await expect(markers(app)).toHaveCount(1);
    await app.getByTestId('detail-delete').click();
    await app.getByTestId('confirm-ok').click();
    await expect(markers(app)).toHaveCount(0);
    await expect(app.getByTestId('place-detail')).toBeHidden();
    expect(await server.api('GET', '/api/places')).toHaveLength(0);
  });

  test('favori depuis la fiche, visible dans « Mes lieux favoris »', async ({ app, server }) => {
    const p = await server.api('POST', '/api/places', place({ name: 'Coup de cœur' }));
    await reload(app);
    await markerFor(app, p.id).click();
    await app.getByTestId('detail-favorite').click();
    await expect(app.getByTestId('detail-favorite')).toHaveAttribute('aria-pressed', 'true');
    await expect(markerFor(app, p.id).locator('.wm-marker__fav')).toBeAttached();
    await app.getByTestId('nav-favorites').click();
    await expect(app.getByTestId('favorites-list')).toContainText('Coup de cœur');
  });

  test('les données et photos sont conservées après redémarrage du serveur', async ({ app, server }) => {
    await app.getByTestId('add-place').click();
    await app.getByTestId('field-name').fill('Persistant');
    await app.getByTestId('field-lat').fill('10.5');
    await app.getByTestId('field-lng').fill('20.25');
    await app.getByTestId('field-photos').setInputFiles([photo('x.png'), photo('y.png')]);
    await app.getByTestId('save-place').click();
    await expect(app.getByTestId('gallery-item')).toHaveCount(2);

    await server.restart();
    await app.goto(server.url);
    await expect(app.locator('.app[data-ready="true"]')).toBeVisible();
    await expect(markers(app)).toHaveCount(1);
    await markers(app).first().click();
    await expect(app.getByTestId('detail-name')).toHaveText('Persistant');
    await expect(app.getByTestId('gallery-item')).toHaveCount(2);
    await expect
      .poll(() => app.locator('[data-testid="gallery-item"] img').evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).naturalWidth > 0)))
      .toBe(true);
  });
});
