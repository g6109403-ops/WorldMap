import { describe, expect, it } from 'vitest';
import { durationRatio, markerSize, SIZE_TIERS } from '../../shared/markerSize.ts';
import { DEFAULT_SETTINGS, normalizeSettings, type MarkerSettings } from '../../shared/settings.ts';

const base: MarkerSettings = { ...DEFAULT_SETTINGS.markers, minSize: 16, maxSize: 56, refMaxHours: 720 };
const DAY = 24;

describe('markerSize – taille selon le temps passé', () => {
  it('quelques heures donnent un marqueur nettement plus petit que plusieurs jours', () => {
    const fewHours = markerSize(3, base);
    const oneDay = markerSize(DAY, base);
    const severalDays = markerSize(5 * DAY, base);
    const severalWeeks = markerSize(21 * DAY, base);
    expect(fewHours).toBeLessThan(oneDay);
    expect(oneDay).toBeLessThan(severalDays);
    expect(severalDays).toBeLessThan(severalWeeks);
    expect(severalDays - fewHours).toBeGreaterThanOrEqual(15);
  });

  it('progression non linéaire (logarithmique) : les petites durées restent distinctes', () => {
    // En linéaire, 3 h et 24 h seraient quasi identiques sur une échelle de 30 jours
    expect(markerSize(DAY, base) - markerSize(3, base)).toBeGreaterThanOrEqual(8);
    // Les très longues durées sont compressées
    expect(markerSize(60 * DAY, base) - markerSize(21 * DAY, base)).toBeLessThan(markerSize(DAY, base) - markerSize(3, base));
  });

  it('respecte toujours la taille minimale et la taille maximale', () => {
    for (const scale of ['log', 'sqrt', 'steps'] as const) {
      const s = { ...base, scale };
      for (const h of [0.01, 0.5, 1, 3, 24, 100, 720, 5000, 1e6]) {
        const size = markerSize(h, s);
        expect(size).toBeGreaterThanOrEqual(16);
        expect(size).toBeLessThanOrEqual(56);
      }
      expect(markerSize(1e6, s)).toBe(56);
    }
  });

  it('durée absente ou nulle → taille minimale', () => {
    expect(markerSize(null, base)).toBe(16);
    expect(markerSize(undefined, base)).toBe(16);
    expect(markerSize(0, base)).toBe(16);
    expect(markerSize(Number.NaN, base)).toBe(16);
  });

  it('mode taille fixe : même taille quelle que soit la durée', () => {
    const fixed = { ...base, durationSizing: false, fixedSize: 30 };
    expect(new Set([null, 1, 24, 500, 10000].map((h) => markerSize(h, fixed)))).toEqual(new Set([30]));
  });

  it('échelle par paliers : quatre tailles correspondant aux catégories de durée', () => {
    const s = { ...base, scale: 'steps' as const };
    const sizes = SIZE_TIERS.map((t) => markerSize(t.hours, s));
    expect(sizes).toEqual([16, 29, 43, 56]);
    expect(markerSize(2, s)).toBe(markerSize(8, s)); // même palier
  });

  it('échelle racine carrée croissante', () => {
    const s = { ...base, scale: 'sqrt' as const };
    expect(markerSize(3, s)).toBeLessThan(markerSize(24, s));
    expect(markerSize(24, s)).toBeLessThan(markerSize(240, s));
  });

  it('min > max inversés sont tolérés', () => {
    const s = { ...base, minSize: 50, maxSize: 20 };
    expect(markerSize(null, s)).toBe(20);
    expect(markerSize(1e6, s)).toBe(50);
  });

  it('durationRatio reste borné entre 0 et 1', () => {
    expect(durationRatio(-5, 'log', 720)).toBe(0);
    expect(durationRatio(1e9, 'log', 720)).toBe(1);
  });

  it('normalizeSettings borne et répare les réglages invalides', () => {
    const s = normalizeSettings({ markers: { minSize: 200, maxSize: 2, scale: 'nope', durationSizing: 'x' }, theme: 'pink' });
    expect(s.markers.minSize).toBe(10);
    expect(s.markers.maxSize).toBe(96);
    expect(s.markers.scale).toBe('log');
    expect(s.markers.durationSizing).toBe(true);
    expect(s.theme).toBe('dark');
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
});
