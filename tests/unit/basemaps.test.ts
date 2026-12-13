import { describe, expect, it } from 'vitest';
import { MAX_ZOOM, TILES, resolveBasemap, type TileKey } from '../../client/src/lib/basemaps.ts';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../shared/settings.ts';

describe('Fonds de carte', () => {
  it('sans clé, les fonds par défaut ne nécessitent aucune clé API', () => {
    expect(resolveBasemap({ basemap: 'auto', theme: 'dark', stadiaApiKey: '' })).toBe('osmDark');
    expect(resolveBasemap({ basemap: 'auto', theme: 'light', stadiaApiKey: '' })).toBe('osmLight');
    expect(resolveBasemap({ basemap: 'dark', theme: 'light', stadiaApiKey: '' })).toBe('osmDark');
    expect(resolveBasemap({ basemap: 'osm', theme: 'dark', stadiaApiKey: '' })).toBe('osm');
    expect(resolveBasemap({ basemap: 'satellite', theme: 'dark', stadiaApiKey: '' })).toBe('satellite');
    for (const key of ['osmDark', 'osmLight', 'osm', 'satellite'] as TileKey[]) expect(TILES[key].url).not.toContain('{apiKey}');
  });

  it('avec une clé personnelle, les fonds Stadia de la v1 sont utilisés', () => {
    expect(resolveBasemap({ basemap: 'auto', theme: 'dark', stadiaApiKey: 'abc-123' })).toBe('stadiaDark');
    expect(resolveBasemap({ basemap: 'light', theme: 'dark', stadiaApiKey: 'abc-123' })).toBe('stadiaLight');
    expect(TILES.stadiaDark.url).toContain('api_key={apiKey}');
  });

  it('aucun fond ne laisse de zone vide en zoom profond (agrandissement au-delà du zoom natif)', () => {
    for (const [key, t] of Object.entries(TILES)) {
      expect(t.nativeZoom, key).toBeLessThanOrEqual(MAX_ZOOM);
      expect(t.nativeZoom, key).toBeGreaterThanOrEqual(16);
      if (t.overlay) expect(t.overlayNativeZoom, key).toBeDefined();
    }
  });

  it('les fonds de secours existent, changent de serveur et ne bouclent pas', () => {
    const host = (k: TileKey) => new URL(TILES[k].url.replace(/\{[^}]+\}/g, '0')).host;
    for (const start of Object.keys(TILES) as TileKey[]) {
      const seen = new Set<TileKey>([start]);
      let k: TileKey | undefined = TILES[start].fallback;
      if (k) expect(host(k), `${start} → ${k}`).not.toBe(host(start));
      while (k) {
        expect(seen.has(k), `boucle depuis ${start}`).toBe(false);
        seen.add(k);
        k = TILES[k].fallback;
      }
    }
  });

  it('chaque fond affiche son attribution', () => {
    for (const [key, t] of Object.entries(TILES)) expect(t.attribution.length, key).toBeGreaterThan(10);
    expect(TILES.osmDark.attribution).toContain('OpenStreetMap');
  });
});

describe('Paramètre « clé API Stadia »', () => {
  it('vide par défaut, et absent des anciennes données (v1) sans erreur', () => {
    expect(DEFAULT_SETTINGS.stadiaApiKey).toBe('');
    expect(normalizeSettings({ theme: 'light', basemap: 'osm' }).stadiaApiKey).toBe('');
  });
  it('accepte une clé valide (espaces retirés) et refuse une valeur suspecte', () => {
    expect(normalizeSettings({ stadiaApiKey: '  ab12-CD_34 ' }).stadiaApiKey).toBe('ab12-CD_34');
    expect(normalizeSettings({ stadiaApiKey: 'x&callback=evil' }).stadiaApiKey).toBe('');
    expect(normalizeSettings({ stadiaApiKey: 42 }).stadiaApiKey).toBe('');
    expect(normalizeSettings({ stadiaApiKey: 'a'.repeat(101) }).stadiaApiKey).toBe('');
  });
});
