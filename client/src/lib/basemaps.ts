import type { Settings } from '@shared/settings.ts';

/**
 * Fonds de carte (données pures, sans dépendance au navigateur : testables unitairement).
 *
 * Fournisseurs retenus (usage personnel, sans clé, conditions d'utilisation respectées) :
 *  - OpenStreetMap (tile.openstreetmap.org) : fonds sombre et clair par défaut. Usage léger autorisé,
 *    attribution obligatoire, application identifiée (User-Agent et Referer), cache HTTP respecté, aucun
 *    téléchargement anticipé. Le rendu sombre / atténué est obtenu par un simple filtre d'affichage.
 *  - Esri World Imagery (satellite) et Esri Gray Canvas (fonds de secours), attribution affichée.
 *  - Stadia Maps (Alidade Smooth, fonds de la version 1) uniquement avec la clé API personnelle de
 *    l'utilisateur : sans clé, Stadia ne tolère que le développement en local.
 * NB : CARTO exige désormais une clé API (tuiles filigranées « API KEY REQUIRED » sans clé) : non utilisé.
 */

export type TileKey = 'osmDark' | 'osmLight' | 'stadiaDark' | 'stadiaLight' | 'osm' | 'satellite' | 'esriDark' | 'esriLight';

export interface TileDef {
  url: string;
  attribution: string;
  subdomains?: string;
  /** Zoom maximal réellement servi par le fournisseur : au-delà, les tuiles sont agrandies (jamais de zone vide). */
  nativeZoom: number;
  /** Couche d'étiquettes superposée (optionnelle) */
  overlay?: string;
  overlayNativeZoom?: number;
  /** Fournisseur de secours si celui-ci ne répond plus */
  fallback?: TileKey;
  /** Classe CSS de la couche (filtre d'affichage : rendu sombre ou atténué) */
  className?: string;
}

/** Zoom maximal de la carte, identique pour tous les fonds (évite que la carte change de limite selon le fond). */
export const MAX_ZOOM = 20;

const OSM_ATTR = '&copy; Contributeurs <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';
const STADIA_ATTR = `&copy; <a href="https://stadiamaps.com/" target="_blank">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/" target="_blank">OpenMapTiles</a> ${OSM_ATTR}`;
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export const TILES: Record<TileKey, TileDef> = {
  osmDark: { url: OSM_URL, attribution: OSM_ATTR, nativeZoom: 19, className: 'wm-tiles--dark', fallback: 'esriDark' },
  osmLight: { url: OSM_URL, attribution: OSM_ATTR, nativeZoom: 19, className: 'wm-tiles--muted', fallback: 'esriLight' },
  stadiaDark: {
    url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png?api_key={apiKey}',
    attribution: STADIA_ATTR,
    nativeZoom: 20,
    fallback: 'osmDark',
  },
  stadiaLight: {
    url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png?api_key={apiKey}',
    attribution: STADIA_ATTR,
    nativeZoom: 20,
    fallback: 'osmLight',
  },
  osm: { url: OSM_URL, attribution: OSM_ATTR, nativeZoom: 19, fallback: 'esriLight' },
  satellite: {
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    overlay: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`,
    overlayNativeZoom: 19,
    attribution: 'Imagerie &copy; Esri, Maxar, Earthstar Geographics',
    nativeZoom: 19,
    fallback: 'osm',
  },
  esriDark: {
    url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    overlay: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
    overlayNativeZoom: 16,
    attribution: 'Fond &copy; Esri, HERE, Garmin, ' + OSM_ATTR,
    nativeZoom: 16,
  },
  esriLight: {
    url: `${ESRI}/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    overlay: `${ESRI}/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
    overlayNativeZoom: 16,
    attribution: 'Fond &copy; Esri, HERE, Garmin, ' + OSM_ATTR,
    nativeZoom: 16,
  },
};

/** Fond de carte à utiliser selon les paramètres (thème, choix, clé Stadia éventuelle). */
export function resolveBasemap(s: Pick<Settings, 'basemap' | 'theme' | 'stadiaApiKey'>): TileKey {
  const style = s.basemap === 'auto' ? s.theme : s.basemap;
  const stadia = !!s.stadiaApiKey;
  if (style === 'dark') return stadia ? 'stadiaDark' : 'osmDark';
  if (style === 'light') return stadia ? 'stadiaLight' : 'osmLight';
  return style;
}
