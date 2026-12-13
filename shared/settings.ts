import type { CategoryId } from './types.ts';
import { CATEGORY_IDS } from './categories.ts';

export type SizeScale = 'log' | 'sqrt' | 'steps';
export type Basemap = 'auto' | 'dark' | 'light' | 'osm' | 'satellite';
export type DurationDisplay = 'auto' | 'hours' | 'days';
export type DurationUnit = 'hours' | 'days' | 'weeks';

export interface MarkerSettings {
  /** true : taille selon le temps passé ; false : taille fixe */
  durationSizing: boolean;
  scale: SizeScale;
  fixedSize: number;
  minSize: number;
  maxSize: number;
  /** Durée (heures) à partir de laquelle un marqueur atteint la taille maximale */
  refMaxHours: number;
}

export interface Settings {
  theme: 'dark' | 'light';
  basemap: Basemap;
  /** Clé API Stadia Maps personnelle (optionnelle) : active les fonds Stadia « Alidade Smooth ». */
  stadiaApiKey: string;
  markers: MarkerSettings;
  visibleCategories: CategoryId[];
  showTripRoutes: boolean;
  durationDisplay: DurationDisplay;
  defaultDurationUnit: DurationUnit;
}

export const MARKER_SIZE_LIMITS = { min: 10, max: 96 };

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  basemap: 'auto',
  stadiaApiKey: '',
  markers: {
    durationSizing: true,
    scale: 'log',
    fixedSize: 26,
    minSize: 16,
    maxSize: 56,
    refMaxHours: 24 * 30,
  },
  visibleCategories: [...CATEGORY_IDS],
  showTripRoutes: true,
  durationDisplay: 'auto',
  defaultDurationUnit: 'days',
};

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

/** Fusionne une valeur inconnue (stockée, importée) avec les valeurs par défaut, en la validant. */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const m = (r.markers && typeof r.markers === 'object' ? r.markers : {}) as Record<string, any>;
  const d = DEFAULT_SETTINGS;
  const L = MARKER_SIZE_LIMITS;
  let minSize = num(m.minSize, d.markers.minSize, L.min, L.max);
  let maxSize = num(m.maxSize, d.markers.maxSize, L.min, L.max);
  if (minSize > maxSize) [minSize, maxSize] = [maxSize, minSize];
  const visible = Array.isArray(r.visibleCategories)
    ? CATEGORY_IDS.filter((id) => r.visibleCategories.includes(id))
    : [...d.visibleCategories];
  return {
    theme: pick(r.theme, ['dark', 'light'] as const, d.theme),
    basemap: pick(r.basemap, ['auto', 'dark', 'light', 'osm', 'satellite'] as const, d.basemap),
    stadiaApiKey: typeof r.stadiaApiKey === 'string' && /^[\w-]{0,100}$/.test(r.stadiaApiKey.trim()) ? r.stadiaApiKey.trim() : d.stadiaApiKey,
    markers: {
      durationSizing: typeof m.durationSizing === 'boolean' ? m.durationSizing : d.markers.durationSizing,
      scale: pick(m.scale, ['log', 'sqrt', 'steps'] as const, d.markers.scale),
      fixedSize: num(m.fixedSize, d.markers.fixedSize, L.min, L.max),
      minSize,
      maxSize,
      refMaxHours: num(m.refMaxHours, d.markers.refMaxHours, 24, 24 * 365),
    },
    visibleCategories: visible,
    showTripRoutes: typeof r.showTripRoutes === 'boolean' ? r.showTripRoutes : d.showTripRoutes,
    durationDisplay: pick(r.durationDisplay, ['auto', 'hours', 'days'] as const, d.durationDisplay),
    defaultDurationUnit: pick(r.defaultDurationUnit, ['hours', 'days', 'weeks'] as const, d.defaultDurationUnit),
  };
}
