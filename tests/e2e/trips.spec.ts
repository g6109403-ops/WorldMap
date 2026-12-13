import { test, expect, place, reload, markers, PNG_1PX } from './fixtures.ts';

test.describe('Voyages', () => {
  test('création, association de plusieurs lieux et filtrage sur la carte', async ({ app, server }) => {
    const a = await server.api('POST', '/api/places', place({ name: 'Étape A', lat: 35.6, lng: 139.7, visitDate: '2026-04-02' }));
    const b = await server.api('POST', '/api/places', place({ name: 'Étape B', lat: 35.0, lng: 135.7, visitDate: '2026-04-05' }));
    await server.api('POST', '/api/places', place({ name: 'Hors voyage', lat: 48.8, lng: 2.3 }));
    await reload(app);
    await expect(markers(app)).toHaveCount(3);

    await app.getByTestId('nav-trips').click();
    await app.getByTestId('new-trip').click();
    await app.getByTestId('trip-name').fill('Japon fictif');
    await app.getByTestId('trip-destinations').fill('Japon');
    await app.getByTestId('trip-start').fill('2026-04-01');
    await app.getByTestId('trip-end').fill('2026-04-10');
    await app.getByTestId('trip-description').fill('Voyage de test');
    await app.getByTestId('save-trip').click();
    await expect(app.getByTestId('trip-detail')).toBeVisible();
    await expect(app.getByTestId('trip-detail')).toContainText('10 jours');

    await app.getByTestId('trip-manage-places').click();
    const modal = app.getByTestId('trip-places-modal');
    await modal.getByText('Étape A').click();
    await modal.getByText('Étape B').click();
    await app.getByTestId('trip-places-save').click();
    await expect(app.getByTestId('trip-places').getByTestId('place-row')).toHaveCount(2);
    // ordre chronologique
    await expect(app.getByTestId('trip-places')).toHaveText(/Étape A[\s\S]*Étape B/);

    await app.getByTestId('trip-show-map').click();
    await expect(markers(app)).toHaveCount(2);
    await expect(app.locator('path.wm-route')).toHaveCount(1);
    await expect(app.getByTestId('active-filters')).toContainText('Japon fictif');

    await app.getByTestId('clear-trip-filter').click();
    await expect(markers(app)).toHaveCount(3);
    await expect(app.locator('path.wm-route')).toHaveCount(0);

    const trips = await server.api('GET', '/api/trips');
    const places = await server.api('GET', '/api/places');
    expect(places.filter((p: any) => p.tripId === trips[0].id).map((p: any) => p.id).sort()).toEqual([a.id, b.id].sort());
  });

  test('filtre par voyage dans le menu, et rattachement depuis le formulaire du lieu', async ({ app, server }) => {
    const t1 = await server.api('POST', '/api/trips', { name: 'Voyage 1' });
    await server.api('POST', '/api/trips', { name: 'Voyage 2' });
    await server.api('POST', '/api/places', place({ name: 'Dans V1', tripId: t1.id, lat: 10, lng: 10 }));
    const free = await server.api('POST', '/api/places', place({ name: 'Libre', lat: 20, lng: 20 }));
    await reload(app);
    await app.getByTestId('filter-button').click();
    await app.getByTestId('filter-trip').selectOption({ label: 'Voyage 1' });
    await expect(markers(app)).toHaveCount(1);
    await app.getByTestId('filter-trip').selectOption('');
    await expect(markers(app)).toHaveCount(2);
    await app.getByTestId('filter-button').click(); // ferme le menu
    await app.getByTestId('world-view').click();
    await app.waitForTimeout(1200); // fin de l'animation de la carte

    await app.locator(`.wm-marker[data-place-id="${free.id}"]`).click();
    await app.getByTestId('detail-edit').click();
    await app.getByTestId('field-trip').selectOption({ label: 'Voyage 1' });
    await app.getByTestId('save-place').click();
    await expect(app.getByTestId('place-detail')).toContainText('Voyage 1');

    await app.getByTestId('filter-button').click();
    await app.getByTestId('filter-trip').selectOption({ label: 'Voyage 1' });
    await expect(markers(app)).toHaveCount(2);
    await app.getByTestId('filter-trip').selectOption({ label: 'Voyage 2' });
    await expect(markers(app)).toHaveCount(0);
  });

  test("photos principales et suppression d'un voyage (les lieux sont conservés)", async ({ app, server }) => {
    const t = await server.api('POST', '/api/trips', { name: 'Éphémère' });
    await server.api('POST', '/api/places', place({ name: 'Reste', tripId: t.id }));
    await reload(app);
    await app.getByTestId('nav-trips').click();
    await app.getByTestId('trip-card').click();
    await app.getByTestId('trip-gallery').getByTestId('gallery-input').setInputFiles([{ name: 'cover.png', mimeType: 'image/png', buffer: PNG_1PX }]);
    await expect(app.getByTestId('trip-gallery').getByTestId('gallery-item')).toHaveCount(1);
    await app.getByTestId('trip-delete').click();
    await app.getByTestId('confirm-ok').click();
    await expect(app.getByTestId('panel-trips')).toBeVisible();
    await expect(app.getByTestId('trip-card')).toHaveCount(0);
    await expect(markers(app)).toHaveCount(1);
    expect((await server.api('GET', '/api/places'))[0].tripId).toBeNull();
  });
});
