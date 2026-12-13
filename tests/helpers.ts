import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../server/app.ts';

/** PNG 1×1 valide (données fictives de test). */
export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export function tempDataDir(label: string): string {
  const root = path.join(os.tmpdir(), 'worldmap-tests');
  fs.mkdirSync(root, { recursive: true });
  return fs.mkdtempSync(path.join(root, `${label}-`));
}

export interface TestServer {
  url: string;
  dataDir: string;
  ctx: ReturnType<typeof createApp>;
  stop: () => Promise<void>;
}

export async function startTestServer(dataDir: string, fetchImpl?: typeof fetch): Promise<TestServer> {
  const ctx = createApp({ dataDir, fetchImpl });
  const server: Server = await new Promise((resolve) => {
    const s = ctx.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    dataDir,
    ctx,
    stop: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          ctx.close();
          resolve();
        });
      }),
  };
}

export function samplePlace(over: Record<string, unknown> = {}) {
  return {
    name: 'Lieu de test',
    country: 'Testland',
    region: 'Région test',
    category: 'voyage',
    lat: 45.5,
    lng: 6.25,
    description: 'Description fictive',
    visitDate: '2026-05-01',
    durationHours: 48,
    notes: 'Notes fictives',
    favorite: false,
    tripId: null,
    fpvDifficulty: null,
    fpvSpotType: null,
    fpvRisks: [],
    fpvRiskNotes: '',
    fpvLastFlight: null,
    ...over,
  };
}
