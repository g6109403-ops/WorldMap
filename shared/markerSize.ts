import type { MarkerSettings } from './settings.ts';

/**
 * Paliers utilisés par l'échelle « steps » (en heures) :
 *  - moins de 12 h       → quelques heures
 *  - jusqu'à 36 h        → une journée
 *  - moins de 14 jours   → plusieurs jours
 *  - 14 jours et plus    → plusieurs semaines
 */
export const SIZE_STEPS = [12, 36, 24 * 14];

export const SIZE_TIERS = [
  { label: 'Quelques heures', hours: 3 },
  { label: 'Une journée', hours: 24 },
  { label: 'Plusieurs jours', hours: 24 * 5 },
  { label: 'Plusieurs semaines', hours: 24 * 21 },
];

/**
 * Position (0 → 1) d'une durée sur l'échelle choisie.
 * Les échelles sont volontairement non linéaires : les écarts entre petites durées
 * restent visibles, tandis que les très longues durées sont « compressées ».
 */
export function durationRatio(hours: number, scale: MarkerSettings['scale'], refMaxHours: number): number {
  const h = Math.max(0, hours);
  const ref = Math.max(1, refMaxHours);
  let t: number;
  switch (scale) {
    case 'sqrt':
      t = Math.sqrt(h) / Math.sqrt(ref);
      break;
    case 'steps': {
      const tier = SIZE_STEPS.findIndex((limit) => h < limit);
      t = (tier === -1 ? SIZE_STEPS.length : tier) / SIZE_STEPS.length;
      break;
    }
    case 'log':
    default:
      t = Math.log1p(h) / Math.log1p(ref);
  }
  return Math.min(1, Math.max(0, t));
}

/** Diamètre du marqueur en pixels, toujours compris entre minSize et maxSize. */
export function markerSize(hours: number | null | undefined, s: MarkerSettings): number {
  if (!s.durationSizing) return Math.round(s.fixedSize);
  const min = Math.min(s.minSize, s.maxSize);
  const max = Math.max(s.minSize, s.maxSize);
  if (hours == null || !Number.isFinite(hours) || hours <= 0) return Math.round(min);
  const t = durationRatio(hours, s.scale, s.refMaxHours);
  return Math.round(min + (max - min) * t);
}
