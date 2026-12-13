import { test as base, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

/** PNG 1×1 utilisé comme tuile et comme photo fictive. */
export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as net.AddressInfo;
      srv.close(() => resolve(port));
    });
  });
}

export class AppServer {
  dataDir: string;
  port = 0;
  proc: ChildProcess | null = null;
  constructor(dataDir: string) {
    this.dataDir = dataDir;
  }
  get url() {
    return `http://127.0.0.1:${this.port}`;
  }
  async start() {
    this.port = await freePort();
    this.proc = spawn(process.execPath, ['server/index.ts'], {
      env: { ...process.env, WORLDMAP_PORT: String(this.port), WORLDMAP_DATA_DIR: this.dataDir },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    this.proc.stdout!.on('data', (d) => (log += d));
    this.proc.stderr!.on('data', (d) => (log += d));
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${this.url}/api/health`);
        if (res.ok) return;
      } catch {
        /* pas encore prêt */
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Le serveur n'a pas démarré : ${log}`);
  }
  async stop() {
    if (!this.proc) return;
    const p = this.proc;
    this.proc = null;
    await new Promise<void>((resolve) => {
      p.once('exit', () => resolve());
      p.kill();
    });
  }
  async restart() {
    await this.stop();
    await this.start();
  }
  /** Crée des données via l'API (données fictives propres au test). */
  async api<T = any>(method: string, url: string, body?: unknown): Promise<T> {
    const res = await fetch(this.url + url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${await res.text()}`);
    return res.status === 204 ? (undefined as T) : res.json();
  }
}

export function place(over: Record<string, unknown> = {}) {
  return {
    name: 'Lieu fictif', country: 'Testland', region: 'Région test', category: 'voyage', lat: 45, lng: 5,
    description: '', visitDate: null, durationHours: null, notes: '', favorite: false, tripId: null,
    fpvDifficulty: null, fpvSpotType: null, fpvRisks: [], fpvRiskNotes: '', fpvLastFlight: null, ...over,
  };
}

/** Intercepte les tuiles et le géocodage : les tests ne dépendent pas d'internet. */
export async function mockNetwork(page: Page) {
  await page.route(/stadiamaps\.com|tile\.openstreetmap\.org|arcgisonline\.com|cartocdn\.com/, (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1PX }),
  );
  await page.route('**/api/geocode/search**', (route) => {
    const q = new URL(route.request().url()).searchParams.get('q') ?? '';
    route.fulfill({
      json: [
        { name: `${q} (centre)`, displayName: `${q}, Région fictive, Pays fictif`, lat: 35.0116, lng: 135.7681, country: 'Japon', countryCode: 'JP', region: 'Kyoto', city: 'Kyoto', bbox: [34.9, 35.1, 135.6, 135.9], type: 'city' },
      ],
    });
  });
  await page.route('**/api/geocode/reverse**', (route) => {
    route.fulfill({ json: { name: 'Lieu inversé', displayName: 'Lieu inversé', lat: 0, lng: 0, country: 'Pays inversé', countryCode: 'XX', region: 'Région inversée', city: '', bbox: null, type: '' } });
  });
}

export const test = base.extend<{ server: AppServer; app: Page }>({
  server: async ({}, use) => {
    const root = path.join(os.tmpdir(), 'worldmap-tests');
    fs.mkdirSync(root, { recursive: true });
    const dir = fs.mkdtempSync(path.join(root, 'e2e-'));
    const server = new AppServer(dir);
    await server.start();
    await use(server);
    await server.stop();
    fs.rmSync(dir, { recursive: true, force: true });
  },
  app: async ({ page, server }, use) => {
    await mockNetwork(page);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(server.url);
    await expect(page.locator('.app[data-ready="true"]')).toBeVisible();
    await use(page);
    expect(errors, 'aucune erreur JavaScript dans la page').toEqual([]);
  },
});

export { expect };

export const markers = (page: Page) => page.locator('.leaflet-marker-pane .wm-marker[data-place-id]');
export const markerFor = (page: Page, id: string) => page.locator(`.leaflet-marker-pane .wm-marker[data-place-id="${id}"]`);

/** Recharge la page et attend que les données soient chargées. */
export async function reload(page: Page) {
  await page.reload();
  await expect(page.locator('.app[data-ready="true"]')).toBeVisible();
}

export function mapState(page: Page) {
  return page.getByTestId('map').evaluate((el: HTMLElement) => ({
    zoom: Number(el.dataset.zoom),
    center: (el.dataset.center ?? '0,0').split(',').map(Number) as [number, number],
    markers: Number(el.dataset.markers ?? 0),
  }));
}
