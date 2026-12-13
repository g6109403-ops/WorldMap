import type { GeocodeResult } from '../shared/types.ts';

const BASE = 'https://nominatim.openstreetmap.org';
// Identifiant générique, sans donnée personnelle (politique d'usage Nominatim)
const USER_AGENT = 'WorldMap/1.0 (application locale de carnet de voyage)';
const MIN_INTERVAL_MS = 1100;

type FetchFn = typeof fetch;

export function createGeocoder(fetchImpl: FetchFn = fetch) {
  const cache = new Map<string, unknown>();
  let queue: Promise<unknown> = Promise.resolve();
  let last = 0;

  function throttled<T>(fn: () => Promise<T>): Promise<T> {
    const run = queue.then(async () => {
      const wait = last + MIN_INTERVAL_MS - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      return fn();
    });
    queue = run.catch(() => undefined);
    return run;
  }

  async function getJson(url: string): Promise<any> {
    if (cache.has(url)) return cache.get(url);
    const data = await throttled(async () => {
      const res = await fetchImpl(url, {
        headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'fr,en' },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) throw new Error(`Service de géocodage indisponible (${res.status})`);
      return res.json();
    });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    cache.set(url, data);
    return data;
  }

  function mapResult(r: any): GeocodeResult {
    const a = r.address ?? {};
    const city = a.city ?? a.town ?? a.village ?? a.municipality ?? a.hamlet ?? '';
    const region = a.state ?? a.region ?? a.county ?? a.province ?? '';
    const bb = Array.isArray(r.boundingbox) ? r.boundingbox.map(Number) : null;
    return {
      name: r.name || city || String(r.display_name ?? '').split(',')[0],
      displayName: r.display_name ?? '',
      lat: Number(r.lat),
      lng: Number(r.lon),
      country: a.country ?? '',
      countryCode: (a.country_code ?? '').toUpperCase(),
      region: [city, region].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(', '),
      city,
      // Nominatim : [sud, nord, ouest, est]
      bbox: bb && bb.length === 4 && bb.every(Number.isFinite) ? [bb[0], bb[1], bb[2], bb[3]] : null,
      type: r.addresstype ?? r.type ?? '',
    };
  }

  return {
    async search(q: string): Promise<GeocodeResult[]> {
      const url = `${BASE}/search?format=jsonv2&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;
      const data = await getJson(url);
      return Array.isArray(data) ? data.map(mapResult) : [];
    },
    async reverse(lat: number, lng: number): Promise<GeocodeResult | null> {
      const url = `${BASE}/reverse?format=jsonv2&addressdetails=1&zoom=14&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`;
      const data = await getJson(url);
      return data && !data.error ? mapResult(data) : null;
    },
  };
}
