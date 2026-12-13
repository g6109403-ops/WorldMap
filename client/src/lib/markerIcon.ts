import L from 'leaflet';
import type { Place } from '@shared/types.ts';
import { getCategory } from '@shared/categories.ts';
import { categorySvg } from './icons.ts';

const cache = new Map<string, L.DivIcon>();

export function placeIcon(place: Place, size: number, theme: 'dark' | 'light', selected: boolean): L.DivIcon {
  const key = [place.id, place.category, size, theme, selected, place.favorite].join('|');
  const hit = cache.get(key);
  if (hit) return hit;
  const cat = getCategory(place.category);
  const color = cat.color[theme];
  const iconPx = Math.max(9, Math.round(size * (place.category === 'fpv' ? 0.46 : 0.5)));
  const showIcon = size >= 16;
  const html =
    `<div class="wm-marker wm-marker--${cat.id}${selected ? ' is-selected' : ''}" data-place-id="${place.id}" data-category="${cat.id}" data-size="${size}" style="--c:${color};--s:${size}px">` +
    `<span class="wm-marker__shape"></span>` +
    (showIcon ? categorySvg(cat.id, iconPx, 2.2, 'wm-marker__icon') : '') +
    (place.favorite ? '<span class="wm-marker__fav" title="Favori"></span>' : '') +
    `</div>`;
  const icon = L.divIcon({ html, className: 'wm-marker-wrap', iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
  if (cache.size > 3000) cache.clear();
  cache.set(key, icon);
  return icon;
}

export const draftIcon = L.divIcon({
  html: '<div class="wm-draft"><span></span></div>',
  className: 'wm-marker-wrap',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

export const searchIcon = L.divIcon({
  html: '<div class="wm-search-pin"></div>',
  className: 'wm-marker-wrap',
  iconSize: [22, 30],
  iconAnchor: [11, 30],
  popupAnchor: [0, -28],
});
