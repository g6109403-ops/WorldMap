import { test, expect, markers, PNG_1PX } from './fixtures.ts';

test.describe('Spots FPV', () => {
  test("création d'un spot avec ses caractéristiques et son marqueur spécifique", async ({ app, server }) => {
    await app.getByTestId('nav-fpv').click();
    await app.getByTestId('new-fpv').click();
    await expect(app.getByTestId('fpv-fields')).toBeVisible();
    await app.getByTestId('field-name').fill('Carrière abandonnée');
    await app.getByTestId('field-lat').fill('45.123456');
    await app.getByTestId('field-lng').fill('5.654321');
    await app.getByTestId('field-difficulty-4').click();
    await app.getByTestId('field-spot-type').selectOption('Industriel');
    await app.getByTestId('field-risk').filter({ hasText: 'Lignes électriques' }).click();
    await app.getByTestId('field-risk').filter({ hasText: 'Public / promeneurs' }).click();
    await app.getByTestId('field-custom-risk').fill('Chiens de garde');
    await app.getByTestId('field-custom-risk').press('Enter');
    await app.getByTestId('field-risk-notes').fill('Ligne HT côté est');
    await app.getByTestId('field-last-flight').fill('2026-11-30');
    await app.getByTestId('field-description').fill('Grands volumes, idéal pour le freestyle');
    await app.getByTestId('field-photos').setInputFiles([
      { name: 'spot.png', mimeType: 'image/png', buffer: PNG_1PX },
      { name: 'vol.mp4', mimeType: 'video/mp4', buffer: Buffer.from('fausse-video') },
    ]);
    await app.getByTestId('save-place').click();

    const detail = app.getByTestId('detail-fpv');
    await expect(detail).toBeVisible();
    await expect(app.getByTestId('detail-fpv-difficulty')).toHaveText('Difficile');
    await expect(app.getByTestId('detail-fpv-type')).toHaveText('Industriel');
    await expect(detail).toContainText('Lignes électriques');
    await expect(detail).toContainText('Chiens de garde');
    await expect(detail).toContainText('Ligne HT côté est');
    await expect(detail).toContainText('30 novembre 2026');
    await expect(app.getByTestId('gallery-item')).toHaveCount(2);
    await expect(app.locator('.gallery__item video')).toHaveCount(1);

    // marqueur spécifique : losange orange, différent des autres catégories
    const m = app.locator('.leaflet-marker-pane .wm-marker--fpv');
    await expect(m).toHaveCount(1);
    const transform = await m.locator('.wm-marker__shape').evaluate((el) => getComputedStyle(el).transform);
    expect(transform).not.toBe('none'); // rotation à 45° → losange
    expect(await m.evaluate((el) => getComputedStyle(el).getPropertyValue('--c').trim())).toBe('#e76624');

    // listé dans « Mes spots drone » (panneau resté ouvert pendant la saisie)
    await expect(app.getByTestId('panel-fpv')).toBeVisible();
    await expect(app.getByTestId('fpv-list')).toContainText('Carrière abandonnée');
    await expect(app.getByTestId('fpv-list')).toContainText('Industriel');

    const [spot] = await server.api('GET', '/api/places');
    expect(spot).toMatchObject({
      category: 'fpv',
      lat: 45.123456,
      lng: 5.654321,
      fpvDifficulty: 4,
      fpvSpotType: 'Industriel',
      fpvRiskNotes: 'Ligne HT côté est',
      fpvLastFlight: '2026-11-30',
    });
    expect(spot.fpvRisks.sort()).toEqual(['Chiens de garde', 'Lignes électriques', 'Public / promeneurs']);
    expect(spot.media.map((x: any) => x.kind).sort()).toEqual(['photo', 'video']);
    await expect(markers(app)).toHaveCount(1);
  });
});
