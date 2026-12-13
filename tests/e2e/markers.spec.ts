import type { Page } from '@playwright/test';
import { test, expect, place, reload, markerFor } from './fixtures.ts';

async function widthOf(page: Page, id: string) {
  return (await markerFor(page, id).boundingBox())!.width;
}

test.describe('Taille des marqueurs selon le temps passé', () => {
  test('quelques heures < une journée < plusieurs jours < plusieurs semaines', async ({ app, server }) => {
    const ids: string[] = [];
    for (const [i, h] of [3, 24, 120, 504].entries()) {
      ids.push((await server.api('POST', '/api/places', place({ name: `D${h}`, lat: 20, lng: -60 + i * 40, durationHours: h }))).id);
    }
    await reload(app);
    const sizes: number[] = [];
    for (const id of ids) sizes.push(await widthOf(app, id));
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThan(sizes[i - 1]);
    expect(sizes[2] - sizes[0]).toBeGreaterThan(15);
    // les tailles respectent le minimum et le maximum par défaut (16 – 56 px)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(56);
  });

  test('les petits marqueurs restent au-dessus des grands', async ({ app, server }) => {
    const big = await server.api('POST', '/api/places', place({ name: 'Grand', lat: 30, lng: 30, durationHours: 24 * 60 }));
    const small = await server.api('POST', '/api/places', place({ name: 'Petit', lat: 30, lng: 30, durationHours: 1 }));
    await reload(app);
    const z = async (id: string) => Number(await markerFor(app, id).locator('xpath=..').evaluate((el) => getComputedStyle(el).zIndex));
    expect(await z(small.id)).toBeGreaterThan(await z(big.id));
    // un clic au centre du groupe atteint le petit marqueur
    const box = (await markerFor(app, small.id).boundingBox())!;
    await app.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(app.getByTestId('detail-name')).toHaveText('Petit');
  });

  test('réglages : taille fixe, tailles min / max, échelle et persistance', async ({ app, server }) => {
    const a = await server.api('POST', '/api/places', place({ name: 'Court', lat: 0, lng: -40, durationHours: 2 }));
    const b = await server.api('POST', '/api/places', place({ name: 'Long', lat: 0, lng: 40, durationHours: 24 * 40 }));
    await reload(app);
    await app.getByTestId('nav-settings').click();

    // tailles minimale et maximale
    await app.getByTestId('setting-min-size').fill('12');
    await app.getByTestId('setting-max-size').fill('80');
    await expect(markerFor(app, b.id)).toHaveAttribute('data-size', '80');
    expect(Number(await markerFor(app, a.id).getAttribute('data-size'))).toBeGreaterThanOrEqual(12);
    expect(Math.round(await widthOf(app, b.id))).toBe(80);

    // mode taille fixe
    await app.getByTestId('setting-duration-sizing').uncheck({ force: true });
    await app.getByTestId('setting-fixed-size').fill('30');
    await expect(markerFor(app, a.id)).toHaveAttribute('data-size', '30');
    await expect(markerFor(app, b.id)).toHaveAttribute('data-size', '30');

    // persistance après rechargement
    await app.waitForTimeout(600);
    await reload(app);
    await expect(markerFor(app, a.id)).toHaveAttribute('data-size', '30');
    await expect(markerFor(app, b.id)).toHaveAttribute('data-size', '30');

    // réactivation + échelle par paliers
    await app.getByTestId('nav-settings').click();
    await app.getByTestId('setting-duration-sizing').check({ force: true });
    await app.getByTestId('setting-scale').getByText('Paliers').click();
    await expect(markerFor(app, a.id)).toHaveAttribute('data-size', '12');
    await expect(markerFor(app, b.id)).toHaveAttribute('data-size', '80');
    // aperçu en direct dans les paramètres : 4 tailles croissantes
    const preview = await app
      .getByTestId('marker-preview')
      .locator('.wm-marker')
      .evaluateAll((els) => els.map((e) => Number((e as HTMLElement).dataset.size)));
    expect(preview).toEqual([...preview].sort((x, y) => x - y));
    expect(new Set(preview).size).toBe(4);
  });
});
