import type { CategoryId } from '@shared/types.ts';

/** Pictogrammes des catégories (SVG, trait 24×24) utilisés à la fois dans l'interface et dans les marqueurs Leaflet. */
const PATHS: Record<CategoryId, string> = {
  voyage:
    '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  fpv:
    '<circle cx="5.5" cy="5.5" r="3"/><circle cx="18.5" cy="5.5" r="3"/><circle cx="5.5" cy="18.5" r="3"/><circle cx="18.5" cy="18.5" r="3"/><path d="M7.8 7.8 10 10M16.2 7.8 14 10M7.8 16.2 10 14M16.2 16.2 14 14"/><rect x="9.5" y="9.5" width="5" height="5" rx="1.2"/>',
  paysage: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  touristique:
    '<path d="M3 22h18"/><path d="M6 18v-7M10 18v-7M14 18v-7M18 18v-7"/><path d="M12 2 20 7H4z"/>',
  autre: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
};

export function categorySvg(id: CategoryId, size: number, strokeWidth = 2, cls = ''): string {
  return `<svg class="${cls}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[id] ?? PATHS.autre}</svg>`;
}
