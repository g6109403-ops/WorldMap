import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PNG_1PX, samplePlace, startTestServer, tempDataDir, type TestServer } from '../helpers.ts';
import type { BackupData, Media, Place, Trip } from '../../shared/types.ts';

let srv: TestServer;
const dataDir = tempDataDir('api');

const json = async <T>(method: string, url: string, body?: unknown): Promise<{ status: number; data: T }> => {
  const res = await fetch(srv.url + url, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : (undefined as T) };
};

async function uploadPhoto(query: string, name = 'photo.png', withThumb = true): Promise<Media> {
  const fd = new FormData();
  fd.append('file', new Blob([PNG_1PX], { type: 'image/png' }), name);
  if (withThumb) fd.append('thumb', new Blob([PNG_1PX], { type: 'image/jpeg' }), 'thumb.jpg');
  const res = await fetch(`${srv.url}/api/media?${query}&name=${encodeURIComponent(name)}`, { method: 'POST', body: fd });
  expect(res.status).toBe(201);
  return res.json();
}

beforeAll(async () => {
  srv = await startTestServer(dataDir);
});
afterAll(async () => {
  await srv.stop();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('Gestion des lieux', () => {
  let placeId = '';

  it('crée un lieu avec ses coordonnées GPS', async () => {
    const { status, data } = await json<Place>('POST', '/api/places', samplePlace({ lat: -13.163068, lng: -72.545128 }));
    expect(status).toBe(201);
    expect(data.id).toBeTruthy();
    expect(data.lat).toBeCloseTo(-13.163068, 6);
    expect(data.lng).toBeCloseTo(-72.545128, 6);
    expect(data.durationHours).toBe(48);
    placeId = data.id;
  });

  it('refuse un lieu invalide (nom vide, coordonnées hors limites)', async () => {
    expect((await json('POST', '/api/places', samplePlace({ name: '  ' }))).status).toBe(400);
    expect((await json('POST', '/api/places', samplePlace({ lat: 95 }))).status).toBe(400);
    expect((await json('POST', '/api/places', samplePlace({ lng: -181 }))).status).toBe(400);
    expect((await json('POST', '/api/places', samplePlace({ category: 'inconnue' }))).status).toBe(400);
  });

  it('modifie un lieu', async () => {
    const { status, data } = await json<Place>('PUT', `/api/places/${placeId}`, samplePlace({ name: 'Nouveau nom', durationHours: 3, favorite: true }));
    expect(status).toBe(200);
    expect(data.name).toBe('Nouveau nom');
    expect(data.durationHours).toBe(3);
    expect(data.favorite).toBe(true);
    const fav = await json<Place>('PATCH', `/api/places/${placeId}/favorite`, { favorite: false });
    expect(fav.data.favorite).toBe(false);
  });

  it('ajoute et sert plusieurs photos pour un même lieu', async () => {
    const a = await uploadPhoto(`placeId=${placeId}`, 'été à Cusco.png');
    const b = await uploadPhoto(`placeId=${placeId}`, 'b.png', false);
    const c = await uploadPhoto(`placeId=${placeId}`, 'c.png');
    expect(a.originalName).toBe('été à Cusco.png');
    expect([a.position, b.position, c.position]).toEqual([0, 1, 2]);
    expect(b.thumbFilename).toBeNull();
    const { data } = await json<Place>('GET', `/api/places/${placeId}`);
    expect(data.media).toHaveLength(3);
    const img = await fetch(`${srv.url}/media/${a.filename}`);
    expect(img.status).toBe(200);
    expect(Buffer.from(await img.arrayBuffer()).equals(PNG_1PX)).toBe(true);
    expect((await fetch(`${srv.url}/media/${a.thumbFilename}`)).status).toBe(200);
  });

  it('refuse les fichiers qui ne sont ni des images ni des vidéos', async () => {
    const fd = new FormData();
    fd.append('file', new Blob(['hello'], { type: 'text/plain' }), 'note.txt');
    const res = await fetch(`${srv.url}/api/media?placeId=${placeId}`, { method: 'POST', body: fd });
    expect(res.status).toBe(400);
  });

  it('supprime une photo (base + disque)', async () => {
    const { data } = await json<Place>('GET', `/api/places/${placeId}`);
    const m = data.media[0];
    expect((await fetch(`${srv.url}/api/media/${m.id}`, { method: 'DELETE' })).status).toBe(204);
    expect(fs.existsSync(path.join(dataDir, 'media', m.filename))).toBe(false);
    expect((await json<Place>('GET', `/api/places/${placeId}`)).data.media).toHaveLength(2);
  });

  it('supprime un lieu et ses fichiers', async () => {
    const { data } = await json<Place>('GET', `/api/places/${placeId}`);
    expect((await json('DELETE', `/api/places/${placeId}`)).status).toBe(204);
    expect((await json('GET', `/api/places/${placeId}`)).status).toBe(404);
    for (const m of data.media) expect(fs.existsSync(path.join(dataDir, 'media', m.filename))).toBe(false);
  });
});

describe('Spots FPV', () => {
  it('enregistre les caractéristiques spécifiques', async () => {
    const { status, data } = await json<Place>(
      'POST',
      '/api/places',
      samplePlace({
        name: 'Spot falaise',
        category: 'fpv',
        lat: 44.123456,
        lng: 5.654321,
        fpvDifficulty: 4,
        fpvSpotType: 'Montagne',
        fpvRisks: ['Vent fort', 'Lignes électriques', 'Vent fort'],
        fpvRiskNotes: 'Ligne HT à 200 m au nord',
        fpvLastFlight: '2026-11-20',
      }),
    );
    expect(status).toBe(201);
    expect(data.fpvDifficulty).toBe(4);
    expect(data.fpvSpotType).toBe('Montagne');
    expect(data.fpvRisks).toEqual(['Vent fort', 'Lignes électriques']);
    expect(data.fpvRiskNotes).toBe('Ligne HT à 200 m au nord');
    expect(data.fpvLastFlight).toBe('2026-11-20');
  });

  it('accepte une vidéo pour un spot', async () => {
    const { data: spot } = await json<Place>('POST', '/api/places', samplePlace({ category: 'fpv', name: 'Spot vidéo' }));
    const fd = new FormData();
    fd.append('file', new Blob([Buffer.from('fake-mp4-data')], { type: 'video/mp4' }), 'vol.mp4');
    const res = await fetch(`${srv.url}/api/media?placeId=${spot.id}&name=vol.mp4`, { method: 'POST', body: fd });
    expect(res.status).toBe(201);
    expect((await res.json()).kind).toBe('video');
  });

  it('les champs FPV sont ignorés pour les autres catégories', async () => {
    const { data } = await json<Place>('POST', '/api/places', samplePlace({ category: 'paysage', fpvDifficulty: 3, fpvRisks: ['Eau'] }));
    expect(data.fpvDifficulty).toBeNull();
    expect(data.fpvRisks).toEqual([]);
  });
});

describe('Voyages', () => {
  let trip: Trip;
  const ids: string[] = [];

  it('crée un voyage', async () => {
    const res = await json<Trip>('POST', '/api/trips', {
      name: 'Voyage test', destinations: 'Testland, Autreland', startDate: '2026-04-01', endDate: '2026-04-20', description: 'd', color: '#00a888',
    });
    expect(res.status).toBe(201);
    trip = res.data;
    expect(trip.name).toBe('Voyage test');
  });

  it('refuse une date de fin antérieure au début', async () => {
    const res = await json('POST', '/api/trips', { name: 'x', startDate: '2026-04-10', endDate: '2026-04-01' });
    expect(res.status).toBe(400);
  });

  it('associe plusieurs lieux et permet de filtrer par voyage', async () => {
    for (let i = 0; i < 3; i++) ids.push((await json<Place>('POST', '/api/places', samplePlace({ name: `Étape ${i}` }))).data.id);
    const direct = await json<Place>('POST', '/api/places', samplePlace({ name: 'Étape directe', tripId: trip.id }));
    expect(direct.data.tripId).toBe(trip.id);
    expect((await json('PUT', `/api/trips/${trip.id}/places`, { placeIds: [...ids, direct.data.id] })).status).toBe(200);
    const places = (await json<Place[]>('GET', '/api/places')).data;
    const inTrip = places.filter((p) => p.tripId === trip.id);
    expect(inTrip.map((p) => p.name).sort()).toEqual(['Étape 0', 'Étape 1', 'Étape 2', 'Étape directe']);
    // retrait d'un lieu
    await json('PUT', `/api/trips/${trip.id}/places`, { placeIds: ids.slice(0, 2) });
    expect((await json<Place[]>('GET', '/api/places')).data.filter((p) => p.tripId === trip.id)).toHaveLength(2);
  });

  it('accepte des photos principales pour le voyage', async () => {
    const m = await uploadPhoto(`tripId=${trip.id}`, 'cover.png');
    expect(m.tripId).toBe(trip.id);
    const t = (await json<Trip[]>('GET', '/api/trips')).data.find((x) => x.id === trip.id)!;
    expect(t.media).toHaveLength(1);
  });

  it('refuse un voyage inexistant pour un lieu', async () => {
    expect((await json('POST', '/api/places', samplePlace({ tripId: 'inexistant' }))).status).toBe(400);
  });

  it('supprimer un voyage conserve ses lieux (détachés)', async () => {
    const extra = await json<Trip>('POST', '/api/trips', { name: 'Éphémère' });
    const p = await json<Place>('POST', '/api/places', samplePlace({ name: 'Garde-moi', tripId: extra.data.id }));
    expect((await json('DELETE', `/api/trips/${extra.data.id}`)).status).toBe(204);
    const after = await json<Place>('GET', `/api/places/${p.data.id}`);
    expect(after.status).toBe(200);
    expect(after.data.tripId).toBeNull();
  });
});

describe('Paramètres', () => {
  it('enregistre et normalise les paramètres', async () => {
    const { data } = await json<any>('PUT', '/api/settings', {
      theme: 'light', markers: { durationSizing: false, fixedSize: 30, minSize: 12, maxSize: 70, scale: 'sqrt', refMaxHours: 336 }, visibleCategories: ['fpv', 'bidon'],
    });
    expect(data.theme).toBe('light');
    expect(data.markers.fixedSize).toBe(30);
    expect(data.visibleCategories).toEqual(['fpv']);
    expect((await json<any>('GET', '/api/settings')).data.markers.scale).toBe('sqrt');
  });
});

describe('Sauvegarde, export et import', () => {
  let exported: BackupData;

  it('exporte toutes les données en JSON', async () => {
    const res = await fetch(`${srv.url}/api/export`);
    expect(res.headers.get('content-disposition')).toMatch(/worldmap-export-.*\.json/);
    exported = await res.json();
    expect(exported.app).toBe('WorldMap');
    expect(exported.places.length).toBeGreaterThanOrEqual(6);
    expect(exported.trips.length).toBe(1);
  });

  it('restaure une sauvegarde ZIP complète (avec médias) dans une installation vierge, à l\'identique', async () => {
    const zipRes = await fetch(`${srv.url}/api/backup`);
    expect(zipRes.status).toBe(200);
    const zip = Buffer.from(await zipRes.arrayBuffer());
    expect(zip.subarray(0, 2).toString()).toBe('PK');

    const freshDir = tempDataDir('restore');
    const fresh = await startTestServer(freshDir);
    try {
      const imp = await fetch(`${fresh.url}/api/import?mode=replace`, { method: 'POST', body: zip });
      expect(imp.status).toBe(200);
      const summary = await imp.json();
      expect(summary.missingMedia).toBe(0);
      expect(summary.places).toBe(exported.places.length);
      const again: BackupData = await (await fetch(`${fresh.url}/api/export`)).json();
      expect(again.places).toEqual(exported.places);
      expect(again.trips).toEqual(exported.trips);
      expect(again.settings).toEqual(exported.settings);
      // les fichiers sont identiques octet par octet
      for (const m of exported.places.flatMap((p) => p.media).concat(exported.trips.flatMap((t) => t.media))) {
        const a = fs.readFileSync(path.join(dataDir, 'media', m.filename));
        const b = fs.readFileSync(path.join(freshDir, 'media', m.filename));
        expect(a.equals(b)).toBe(true);
      }
    } finally {
      await fresh.stop();
      fs.rmSync(freshDir, { recursive: true, force: true });
    }
  });

  it('import JSON en mode remplacement : restaure l\'état exporté et crée une sauvegarde de sécurité', async () => {
    await json('POST', '/api/places', samplePlace({ name: 'Ajouté après export' }));
    const res = await fetch(`${srv.url}/api/import?mode=replace`, { method: 'POST', body: JSON.stringify(exported) });
    expect(res.status).toBe(200);
    const summary = await res.json();
    expect(summary.safetyBackup).toMatch(/^avant-import-.*\.zip$/);
    expect(fs.existsSync(path.join(dataDir, 'backups', summary.safetyBackup))).toBe(true);
    const now: BackupData = await (await fetch(`${srv.url}/api/export`)).json();
    expect(now.places).toEqual(exported.places);
    expect(now.places.find((p) => p.name === 'Ajouté après export')).toBeUndefined();
  });

  it('import d\'un fichier envoyé avec le type application/json', async () => {
    const res = await fetch(`${srv.url}/api/import?mode=merge`, { method: 'POST', body: JSON.stringify(exported), headers: { 'Content-Type': 'application/json' } });
    expect(res.status).toBe(200);
    expect((await res.json()).places).toBe(exported.places.length);
  });

  it('import en mode fusion : ajoute sans supprimer', async () => {
    const extra = { ...exported, places: [{ ...exported.places[0], id: 'fusion-1', name: 'Fusionné', media: [] }], trips: [] };
    const res = await fetch(`${srv.url}/api/import?mode=merge`, { method: 'POST', body: JSON.stringify(extra) });
    expect(res.status).toBe(200);
    const places = (await json<Place[]>('GET', '/api/places')).data;
    expect(places).toHaveLength(exported.places.length + 1);
    expect(places.find((p) => p.id === 'fusion-1')?.name).toBe('Fusionné');
  });

  it('rejette un fichier invalide sans rien modifier', async () => {
    const before = (await json<Place[]>('GET', '/api/places')).data.length;
    for (const body of ['pas du json', JSON.stringify({ app: 'Autre' }), JSON.stringify({ ...exported, places: [{ name: 'x' }] })]) {
      const res = await fetch(`${srv.url}/api/import?mode=replace`, { method: 'POST', body });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBeTruthy();
    }
    expect((await json<Place[]>('GET', '/api/places')).data.length).toBe(before);
  });
});

describe('Persistance', () => {
  it('conserve toutes les données après redémarrage du serveur', async () => {
    const before = await (await fetch(`${srv.url}/api/export`)).json();
    await srv.stop();
    srv = await startTestServer(dataDir);
    const after = await (await fetch(`${srv.url}/api/export`)).json();
    expect(after.places).toEqual(before.places);
    expect(after.trips).toEqual(before.trips);
    expect(after.settings).toEqual(before.settings);
    const m = after.trips[0].media[0];
    expect((await fetch(`${srv.url}/media/${m.filename}`)).status).toBe(200);
  });
});

describe('Géocodage', () => {
  it('relaie la recherche vers Nominatim et normalise la réponse', async () => {
    const calls: string[] = [];
    const fakeFetch = (async (url: string) => {
      calls.push(url);
      return new Response(
        JSON.stringify([{ lat: '35.0116', lon: '135.7681', name: 'Kyoto', display_name: 'Kyoto, Japon', boundingbox: ['34.8', '35.3', '135.5', '136.0'], address: { city: 'Kyoto', state: 'Préfecture de Kyoto', country: 'Japon', country_code: 'jp' } }]),
        { headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;
    const dir = tempDataDir('geo');
    const s = await startTestServer(dir, fakeFetch);
    try {
      const res = await (await fetch(`${s.url}/api/geocode/search?q=Kyoto`)).json();
      expect(calls[0]).toContain('nominatim.openstreetmap.org/search');
      expect(res[0]).toMatchObject({ name: 'Kyoto', country: 'Japon', countryCode: 'JP', lat: 35.0116, lng: 135.7681 });
      expect(res[0].region).toBe('Kyoto, Préfecture de Kyoto');
    } finally {
      await s.stop();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
