import type { Place, Trip } from './types.ts';

export interface Stats {
  countries: number;
  countryList: string[];
  places: number;
  fpvSpots: number;
  favorites: number;
  totalHours: number;
  trips: number;
  recent: Place[];
  byCategory: Record<string, number>;
}

function normalizeCountry(c: string) {
  return c.trim().toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function computeStats(places: Place[], trips: Trip[], recentCount = 5): Stats {
  const countries = new Map<string, string>();
  const byCategory: Record<string, number> = {};
  let totalHours = 0;
  for (const p of places) {
    if (p.country.trim()) {
      const key = normalizeCountry(p.country);
      if (!countries.has(key)) countries.set(key, p.country.trim());
    }
    if (p.durationHours && p.durationHours > 0) totalHours += p.durationHours;
    byCategory[p.category] = (byCategory[p.category] ?? 0) + 1;
  }
  const recent = [...places].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, recentCount);
  return {
    countries: countries.size,
    countryList: [...countries.values()].sort((a, b) => a.localeCompare(b, 'fr')),
    places: places.length,
    fpvSpots: places.filter((p) => p.category === 'fpv').length,
    favorites: places.filter((p) => p.favorite).length,
    totalHours,
    trips: trips.length,
    recent,
    byCategory,
  };
}
