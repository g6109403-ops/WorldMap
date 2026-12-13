import type { DurationDisplay, DurationUnit } from './settings.ts';

export const UNIT_HOURS: Record<DurationUnit, number> = { hours: 1, days: 24, weeks: 24 * 7 };
export const UNIT_LABELS: Record<DurationUnit, string> = { hours: 'heures', days: 'jours', weeks: 'semaines' };

export function toHours(value: number, unit: DurationUnit): number {
  return value * UNIT_HOURS[unit];
}

/** Choisit l'unité la plus naturelle pour éditer une durée existante. */
export function fromHours(hours: number): { value: number; unit: DurationUnit } {
  if (hours >= 24 * 7 && Number.isInteger(+(hours / (24 * 7)).toFixed(4))) return { value: hours / (24 * 7), unit: 'weeks' };
  if (hours >= 24 && Number.isInteger(+(hours / 24).toFixed(4))) return { value: hours / 24, unit: 'days' };
  if (hours >= 24) return { value: round(hours / 24, 2), unit: 'days' };
  return { value: round(hours, 2), unit: 'hours' };
}

function round(n: number, digits: number) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function fr(n: number, digits = 1) {
  return round(n, digits).toLocaleString('fr-FR');
}

export function formatDuration(hours: number | null | undefined, mode: DurationDisplay = 'auto'): string {
  if (hours == null || !Number.isFinite(hours) || hours <= 0) return '—';
  if (mode === 'hours') return `${fr(hours)} h`;
  if (mode === 'days') return `${fr(hours / 24)} j`;
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 24) {
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
  }
  const totalH = Math.round(hours);
  if (totalH < 24 * 14) {
    const d = Math.floor(totalH / 24);
    const h = totalH % 24;
    return h ? `${d} j ${h} h` : `${d} j`;
  }
  const totalD = Math.round(hours / 24);
  const w = Math.floor(totalD / 7);
  const d = totalD % 7;
  return d ? `${w} sem ${d} j` : `${w} sem`;
}
