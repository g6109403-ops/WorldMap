import type { Page, Route } from '@playwright/test';
import { test, expect, place, markerFor, PNG_1PX, type AppServer } from './fixtures.ts';

/**
 * Fiabilité du chargement des tuiles : zooms profonds, erreurs réseau, nouvelles tentatives,
 * zooms et déplacements rapides, zones géographiques variées, grand nombre de marqueurs.
 * Les tuiles sont simulées (aucune dépendance à internet) : on contrôle précisément les échecs.
 */

const TILE_HOSTS = /stadiamaps\.com|tile\.openstreetmap\.org|arcgisonline\.com|cartocdn\.com/;

type TileHandler = (route: Route, url: string, attempt: number) => Promise<void> | void;

interface TileLog {
  requests: string[];
  attempts: Map<string, number>;
  /** Requêtes lancées pour une tuile dont une requête identique était encore en cours (gaspillage) */
  concurrentDuplicates: number;
  duplicateUrls: string[];
}

/**
 * Intercepte les tuiles avec un comportement personnalisé (par défaut : succès immédiat).
 * NB : l'interception désactive le cache HTTP du navigateur ; une tuile revisitée est donc redemandée
 * ici alors qu'elle serait servie par le cache en usage réel.
 */
async function routeTiles(page: Page, handler?: TileHandler): Promise<TileLog> {
  const log: TileLog = { requests: [], attempts: new Map(), concurrentDuplicates: 0, duplicateUrls: [] };
  // Requêtes en cours vues par le navigateur (une requête annulée par la carte n'est plus « en cours »)
  const inFlight = new Map<string, number>();
  const isTile = (url: string) => TILE_HOSTS.test(url);
  page.on('request', (r) => {
    const url = r.url();
    if (!isTile(url)) return;
    if (inFlight.get(url)) {
      log.concurrentDuplicates++;
      log.duplicateUrls.push(url);
    }
    inFlight.set(url, (inFlight.get(url) ?? 0) + 1);
  });
  const settle = (r: { url: () => string }) => isTile(r.url()) && inFlight.set(r.url(), Math.max(0, (inFlight.get(r.url()) ?? 1) - 1));
  page.on('requestfinished', settle);
  page.on('requestfailed', settle);
  await page.route(TILE_HOSTS, async (route) => {
    const url = route.request().url();
    const attempt = (log.attempts.get(url) ?? 0) + 1;
    log.attempts.set(url, attempt);
    log.requests.push(url);
    if (handler) await handler(route, url, attempt);
    else await route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX });
  });
  await page.route('**/api/geocode/**', (route) => route.fulfill({ json: [] }));
  return log;
}

const ok = (route: Route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX });

async function open(page: Page, server: AppServer) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.url);
  await expect(page.locator('.app[data-ready="true"]')).toBeVisible();
  return errors;
}

/** État des tuiles du fond de carte (première couche du panneau des tuiles), niveau de zoom courant. */
function baseTiles(page: Page) {
  return page.evaluate(() => {
    const layer = document.querySelector('.leaflet-tile-pane .leaflet-layer');
    if (!layer) return { total: 0, loaded: 0, broken: 0, z: null as number | null };
    const levels = [...layer.querySelectorAll<HTMLElement>('.leaflet-tile-container')];
    const current = levels.sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))[0];
    const imgs = current ? [...current.querySelectorAll<HTMLImageElement>('img.leaflet-tile')] : [];
    const map = (window as any).__worldmap;
    return {
      total: imgs.length,
      loaded: imgs.filter((i) => i.complete && i.naturalWidth > 0 && i.classList.contains('leaflet-tile-loaded')).length,
      broken: imgs.filter((i) => i.complete && i.naturalWidth === 0).length,
      z: map ? map.getZoom() : null,
    };
  });
}

async function setView(page: Page, lat: number, lng: number, zoom: number) {
  await page.evaluate(([la, ln, z]) => (window as any).__worldmap.setView([la, ln], z, { animate: false }), [lat, lng, zoom] as const);
}

/** Attend que toutes les tuiles visibles du fond de carte soient chargées correctement. */
async function expectBaseComplete(page: Page, timeout = 15_000) {
  await expect
    .poll(async () => {
      const s = await baseTiles(page);
      return s.total > 0 && s.loaded === s.total ? 'complet' : JSON.stringify(s);
    }, { timeout })
    .toBe('complet');
}

test.describe('Fiabilité de la cartographie', () => {
  test('zoom au-delà de la résolution native : le fond reste affiché (satellite, zoom 20)', async ({ page, server }) => {
    await server.api('PUT', '/api/settings', { basemap: 'satellite' });
    await routeTiles(page);
    const errors = await open(page, server);
    await setView(page, 45.8326, 6.8652, 20);
    await expect.poll(async () => (await baseTiles(page)).z).toBe(20);
    await expectBaseComplete(page);
    expect(errors).toEqual([]);
  });

  test('fond de secours après panne du fournisseur principal, sans zone vide aux zooms élevés', async ({ page, server }) => {
    await server.api('PUT', '/api/settings', { theme: 'dark', basemap: 'auto' });
    // Le fournisseur principal (fond sombre) est en panne, Esri répond
    await routeTiles(page, (route, url) => (/arcgisonline/.test(url) ? ok(route) : route.fulfill({ status: 503, body: '' })));
    const errors = await open(page, server);
    await expect(page.getByTestId('map')).toHaveAttribute('data-basemap', 'esriDark', { timeout: 20_000 });
    for (const z of [12, 16, 18]) {
      await setView(page, 48.8566, 2.3522, z);
      await expectBaseComplete(page);
    }
    expect(errors).toEqual([]);
  });

  test('les tuiles en échec sont retentées automatiquement jusqu’au succès', async ({ page, server }) => {
    // Chaque tuile échoue deux fois (erreur 503 puis coupure réseau) avant de répondre
    const log = await routeTiles(page, (route, _url, attempt) =>
      attempt === 1 ? route.fulfill({ status: 503, body: '' }) : attempt === 2 ? route.abort('failed') : ok(route),
    );
    const errors = await open(page, server);
    await setView(page, 46.2, 6.15, 9);
    await expectBaseComplete(page, 30_000);
    // les nouvelles tentatives restent bornées (pas de rafale de requêtes)
    const maxAttempts = Math.max(...log.attempts.values());
    expect(maxAttempts).toBeLessThanOrEqual(4);
    expect(errors).toEqual([]);
  });

  test('coupure réseau prolongée puis retour de la connexion : la carte se complète seule', async ({ page, server }) => {
    let online = false;
    await routeTiles(page, (route) => (online ? ok(route) : route.abort('internetdisconnected')));
    const errors = await open(page, server);
    await setView(page, 35.68, 139.76, 11);
    // L'indicateur signale le problème au lieu de laisser une carte vide sans explication
    await expect(page.getByTestId('map-status')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('map-status')).toHaveAttribute('data-state', /error|offline/, { timeout: 30_000 });
    online = true;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expectBaseComplete(page, 20_000);
    await expect(page.getByTestId('map-status')).toBeHidden({ timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test('bouton « Réessayer » de l’indicateur relance les zones en échec', async ({ page, server }) => {
    let fail = true;
    await routeTiles(page, (route) => (fail ? route.fulfill({ status: 500, body: '' }) : ok(route)));
    const errors = await open(page, server);
    await setView(page, -33.87, 151.21, 10);
    await expect(page.getByTestId('map-status')).toHaveAttribute('data-state', 'error', { timeout: 40_000 });
    fail = false;
    await page.getByTestId('map-status-retry').click();
    await expectBaseComplete(page, 15_000);
    await expect(page.getByTestId('map-status')).toBeHidden({ timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test('indicateur discret pendant le chargement d’une zone lente', async ({ page, server }) => {
    let slow = false;
    await routeTiles(page, async (route) => {
      if (slow) await new Promise((r) => setTimeout(r, 2500));
      await ok(route).catch(() => undefined);
    });
    const errors = await open(page, server);
    await expectBaseComplete(page);
    slow = true;
    await setView(page, 64.14, -21.94, 12);
    await expect(page.getByTestId('map-status')).toHaveAttribute('data-state', 'loading');
    await expectBaseComplete(page);
    await expect(page.getByTestId('map-status')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('zooms et déplacements rapides : aucune zone bloquée, pas de requêtes répétées', async ({ page, server }) => {
    const log = await routeTiles(page, async (route) => {
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 160));
      await ok(route).catch(() => undefined);
    });
    const errors = await open(page, server);
    await page.getByTestId('nav-dashboard').click(); // ferme le panneau
    const box = (await page.getByTestId('map').boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    for (let i = 0; i < 12; i++) {
      await page.mouse.wheel(0, -300);
      await page.waitForTimeout(60);
    }
    for (let i = 0; i < 6; i++) {
      await page.mouse.down();
      await page.mouse.move(cx + (i % 2 ? 300 : -300), cy + (i % 3 ? 150 : -150), { steps: 4 });
      await page.mouse.up();
    }
    for (let i = 0; i < 6; i++) {
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(40);
    }
    await expectBaseComplete(page, 20_000);
    const dup = [...log.attempts.values()].filter((n) => n > 1).length;
    test.info().annotations.push({
      type: 'requêtes de tuiles',
      description: `${log.requests.length} requêtes, ${log.attempts.size} tuiles distinctes, ${dup} revisitées (cache désactivé par le test), ${log.concurrentDuplicates} doublons simultanés ${log.duplicateUrls.join(' ')}`,
    });
    // Jamais deux requêtes simultanées pour la même tuile, et pas de boucle de requêtes
    expect(log.concurrentDuplicates).toBe(0);
    expect(Math.max(...log.attempts.values())).toBeLessThanOrEqual(4);
    expect(errors).toEqual([]);
  });

  test('chargement correct de zones géographiques variées (y compris l’antiméridien)', async ({ page, server }) => {
    const log = await routeTiles(page);
    const errors = await open(page, server);
    const zones: [string, number, number, number][] = [
      ['Paris', 48.8566, 2.3522, 13],
      ['Tokyo', 35.6762, 139.6503, 15],
      ['Sydney', -33.8688, 151.2093, 11],
      ['Reykjavik', 64.1466, -21.9426, 9],
      ['Fidji (antiméridien)', -17.7134, 179.9, 7],
      ['Ushuaïa', -54.8019, -68.303, 12],
      ['New York', 40.7128, -74.006, 17],
    ];
    for (const [name, lat, lng, z] of zones) {
      const before = log.requests.length;
      await setView(page, lat, lng, z);
      await expectBaseComplete(page);
      const urls = log.requests.slice(before);
      expect(urls.length, `${name} : des tuiles ont été demandées`).toBeGreaterThan(0);
      expect(urls.some((u) => u.includes(`/${Math.round(z)}/`)), `${name} : tuiles du bon niveau de zoom`).toBe(true);
    }
    expect(errors).toEqual([]);
  });

  test('grand nombre de marqueurs : affichage, zoom et sélection restent fluides', async ({ page, server }) => {
    test.setTimeout(120_000);
    const N = 3000;
    const now = new Date().toISOString();
    const places = Array.from({ length: N }, (_, i) => ({
      ...place({ name: `Spot ${i}`, category: ['voyage', 'fpv', 'paysage', 'touristique', 'autre'][i % 5], lat: -60 + ((i * 37) % 1200) / 10, lng: -170 + ((i * 53) % 3400) / 10, durationHours: (i % 50) + 1 }),
      id: `bulk-${i}`, createdAt: now, updatedAt: now, media: [],
    }));
    const res = await fetch(`${server.url}/api/import?mode=merge`, {
      method: 'POST',
      body: JSON.stringify({ app: 'WorldMap', format: 1, exportedAt: now, places, trips: [] }),
    });
    expect(res.status).toBe(200);
    await routeTiles(page);
    const t0 = Date.now();
    const errors = await open(page, server);
    await expect(page.getByTestId('map')).toHaveAttribute('data-markers', String(N), { timeout: 30_000 });
    const loadMs = Date.now() - t0;

    // Zoom avant / arrière et déplacement : mesure du temps de réponse de la carte
    const timing = await page.evaluate(async () => {
      const map = (window as any).__worldmap;
      const wait = () => new Promise<void>((r) => map.once('moveend', () => r()));
      const t = performance.now();
      for (const [lat, lng, z] of [[45, 5, 5], [10, 100, 4], [-20, -60, 6], [25, 10, 2.5]] as const) {
        const p = wait();
        map.setView([lat, lng], z, { animate: false });
        await p;
      }
      return performance.now() - t;
    });
    await page.getByTestId('nav-dashboard').click();
    // le lieu n° 0 est en (-60, -170) : on centre la carte dessus avant de cliquer
    await setView(page, -60, -170, 8);
    const first = markerFor(page, 'bulk-0');
    await expect(first).toBeVisible();
    const t1 = Date.now();
    await first.click();
    await expect(page.getByTestId('place-detail')).toBeVisible();
    const selectMs = Date.now() - t1;
    test.info().annotations.push({ type: 'performance', description: `${N} lieux : chargement ${loadMs} ms, 4 changements de vue ${Math.round(timing)} ms, sélection ${selectMs} ms` });
    expect(timing).toBeLessThan(4000);
    expect(selectMs).toBeLessThan(2500);
    expect(errors).toEqual([]);
  });
});
