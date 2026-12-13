export function formatDate(iso: string | null | undefined, style: 'long' | 'short' = 'long'): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', style === 'long' ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatRange(start: string | null, end: string | null): string {
  if (start && end) return start === end ? formatDate(start) : `${formatDate(start, 'short')} → ${formatDate(end, 'short')}`;
  if (start) return `Depuis le ${formatDate(start)}`;
  if (end) return `Jusqu'au ${formatDate(end)}`;
  return 'Dates non renseignées';
}

export function tripDays(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const ms = new Date(`${end}T12:00:00`).getTime() - new Date(`${start}T12:00:00`).getTime();
  return Math.round(ms / 86400000) + 1;
}

export function formatCoord(lat: number, lng: number): string {
  const f = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(5)}° ${v >= 0 ? pos : neg}`;
  return `${f(lat, 'N', 'S')}, ${f(lng, 'E', 'O')}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} o`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} Ko`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} Mo`;
  return `${(n / 1024 ** 3).toFixed(2)} Go`;
}

/** Accepte « 48.85 », « 48,85 » ; renvoie null si invalide. */
export function parseCoord(text: string, limit: number): number | null {
  const t = text.trim().replace(',', '.');
  if (!t || !/^-?\d+(\.\d+)?$/.test(t)) return null;
  const v = Number(t);
  return Math.abs(v) <= limit ? v : null;
}

/** Détecte un couple « lat, lng » collé dans un champ. */
export function parseLatLngPair(text: string): { lat: number; lng: number } | null {
  const m = text.trim().match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
  if (!m) return null;
  const lat = parseCoord(m[1], 90);
  const lng = parseCoord(m[2], 180);
  return lat != null && lng != null ? { lat, lng } : null;
}

export function normalize(s: string): string {
  return s.toLocaleLowerCase('fr-FR').normalize('NFD').replace(/[̀-ͯ]/g, '');
}
