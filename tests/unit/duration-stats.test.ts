import { describe, expect, it } from 'vitest';
import { formatDuration, fromHours, toHours } from '../../shared/duration.ts';
import { computeStats } from '../../shared/stats.ts';
import type { Place, Trip } from '../../shared/types.ts';

describe('durées', () => {
  it('conversion des unités', () => {
    expect(toHours(3, 'hours')).toBe(3);
    expect(toHours(2, 'days')).toBe(48);
    expect(toHours(1, 'weeks')).toBe(168);
    expect(fromHours(48)).toEqual({ value: 2, unit: 'days' });
    expect(fromHours(336)).toEqual({ value: 2, unit: 'weeks' });
    expect(fromHours(5)).toEqual({ value: 5, unit: 'hours' });
    expect(fromHours(36)).toEqual({ value: 1.5, unit: 'days' });
  });

  it('affichage automatique lisible', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(0.5)).toBe('30 min');
    expect(formatDuration(3)).toBe('3 h');
    expect(formatDuration(2.5)).toBe('2 h 30');
    expect(formatDuration(24)).toBe('1 j');
    expect(formatDuration(30)).toBe('1 j 6 h');
    expect(formatDuration(24 * 21)).toBe('3 sem');
    expect(formatDuration(24 * 17)).toBe('2 sem 3 j');
  });

  it('affichage en heures ou en jours', () => {
    expect(formatDuration(36, 'hours')).toBe('36 h');
    expect(formatDuration(36, 'days')).toBe('1,5 j');
  });
});

function place(p: Partial<Place>): Place {
  return {
    id: Math.random().toString(36), name: 'x', country: '', region: '', category: 'voyage', lat: 0, lng: 0,
    description: '', visitDate: null, durationHours: null, notes: '', favorite: false, tripId: null,
    fpvDifficulty: null, fpvSpotType: null, fpvRisks: [], fpvRiskNotes: '', fpvLastFlight: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', media: [], ...p,
  };
}

describe('statistiques du tableau de bord', () => {
  it('compte pays (sans doublons ni casse/accents), lieux, spots, temps total, voyages, récents', () => {
    const places = [
      place({ country: 'France', durationHours: 24, createdAt: '2026-01-01T00:00:00Z' }),
      place({ country: ' france ', category: 'fpv', durationHours: 2, createdAt: '2026-03-01T00:00:00Z' }),
      place({ country: 'Japon', durationHours: 120, favorite: true, createdAt: '2026-02-01T00:00:00Z' }),
      place({ country: 'Pérou', category: 'fpv', createdAt: '2026-04-01T00:00:00Z' }),
      place({ country: 'perou', createdAt: '2025-04-01T00:00:00Z' }),
    ];
    const trips = [{ id: 't1' }, { id: 't2' }] as Trip[];
    const s = computeStats(places, trips, 3);
    expect(s.countries).toBe(3);
    expect(s.places).toBe(5);
    expect(s.fpvSpots).toBe(2);
    expect(s.favorites).toBe(1);
    expect(s.totalHours).toBe(146);
    expect(s.trips).toBe(2);
    expect(s.recent.map((p) => p.createdAt)).toEqual(['2026-04-01T00:00:00Z', '2026-03-01T00:00:00Z', '2026-02-01T00:00:00Z']);
    expect(s.byCategory).toEqual({ voyage: 3, fpv: 2 });
  });
});
