import { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import { filterPlaces, useStore } from '../store.ts';
import { markerSize } from '@shared/markerSize.ts';
import { MARKER_SIZE_LIMITS, type Settings } from '@shared/settings.ts';
import { draftIcon, placeIcon, searchIcon } from '../lib/markerIcon.ts';

interface TileDef {
  url: string;
  attribution: string;
  subdomains?: string;
  maxZoom: number;
  /** Couche d'étiquettes superposée (optionnelle) */
  overlay?: string;
  /** Fournisseur de secours si les tuiles ne se chargent pas */
  fallback?: TileKey;
}
type TileKey = 'dark' | 'light' | 'osm' | 'satellite' | 'esriDark';

const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>';
const STADIA_ATTR = `&copy; <a href="https://stadiamaps.com/" target="_blank">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/" target="_blank">OpenMapTiles</a> ${OSM_ATTR}`;
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';

export const TILES: Record<TileKey, TileDef> = {
  dark: { url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/{z}/{x}/{y}{r}.png', attribution: STADIA_ATTR, maxZoom: 20, fallback: 'esriDark' },
  light: { url: 'https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}{r}.png', attribution: STADIA_ATTR, maxZoom: 20, fallback: 'osm' },
  osm: { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM_ATTR, maxZoom: 19 },
  satellite: {
    url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`,
    overlay: `${ESRI}/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}`,
    attribution: 'Imagerie &copy; Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
  esriDark: {
    url: `${ESRI}/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}`,
    overlay: `${ESRI}/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}`,
    attribution: 'Fond &copy; Esri, HERE, Garmin, ' + OSM_ATTR,
    maxZoom: 16,
  },
};

const WORLD_VIEW: [number, number] = [25, 10];

/** Marges occupées par les panneaux flottants, pour centrer les lieux dans la zone réellement visible. */
function insets(container: HTMLElement) {
  const box = container.getBoundingClientRect();
  const panel = container.parentElement?.querySelector('.panel')?.getBoundingClientRect();
  const drawer = container.parentElement?.querySelector('.drawer')?.getBoundingClientRect();
  const left = panel && panel.width ? panel.right - box.left + 16 : 0;
  const right = drawer && drawer.width ? box.right - drawer.left + 16 : 0;
  // Sur écran étroit, un tiroir pleine largeur masque tout : on l'ignore
  const usable = box.width - left - right > 240;
  return { top: 72, bottom: 20, left: usable ? left : 0, right: usable ? right : 0 };
}

function flyToVisible(map: L.Map, container: HTMLElement, lat: number, lng: number, zoom: number, animate = true) {
  const i = insets(container);
  const pt = map.project([lat, lng], zoom).subtract([(i.left - i.right) / 2, (i.top - i.bottom) / 2]);
  const center = map.unproject(pt, zoom);
  if (animate) map.flyTo(center, zoom, { duration: 0.9 });
  else map.setView(center, zoom, { animate: false });
}

function fitVisible(map: L.Map, container: HTMLElement, bounds: L.LatLngBoundsExpression, maxZoom: number, animate = true) {
  const i = insets(container);
  const opts = { paddingTopLeft: L.point(i.left + 40, i.top + 30), paddingBottomRight: L.point(i.right + 40, i.bottom + 60), maxZoom };
  if (animate) map.flyToBounds(bounds, { ...opts, duration: 0.9 });
  else map.fitBounds(bounds, { ...opts, animate: false });
}

export function resolveBasemap(s: Settings): TileKey {
  return s.basemap === 'auto' ? (s.theme === 'dark' ? 'dark' : 'light') : s.basemap;
}

export default function MapView() {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef(new Map<string, L.Marker>());
  const routeRef = useRef<L.Polyline | null>(null);
  const draftRef = useRef<L.Marker | null>(null);
  const searchRef = useRef<L.Marker | null>(null);
  const fittedRef = useRef(false);

  const places = useStore((s) => s.places);
  const trips = useStore((s) => s.trips);
  const settings = useStore((s) => s.settings);
  const filters = useStore((s) => s.filters);
  const selectedPlaceId = useStore((s) => s.selectedPlaceId);
  const pickMode = useStore((s) => s.pickMode);
  const draft = useStore((s) => s.draft);
  const editor = useStore((s) => s.editor);
  const mapCommand = useStore((s) => s.mapCommand);
  const searchPin = useStore((s) => s.searchPin);
  const ready = useStore((s) => s.ready);

  const visible = useMemo(() => filterPlaces(places, settings, filters), [places, settings, filters]);

  // ----- Initialisation -----
  useEffect(() => {
    const el = containerRef.current!;
    const map = L.map(el, {
      zoomControl: false,
      worldCopyJump: true,
      minZoom: 2,
      maxBounds: [[-88, -540], [88, 540]],
      maxBoundsViscosity: 0.8,
      zoomSnap: 0.5,
      attributionControl: true,
    }).setView(WORLD_VIEW, 2.5);
    map.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Zoomer', zoomOutTitle: 'Dézoomer' }).addTo(map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(map);
    mapRef.current = map;
    (window as any).__worldmap = map;

    const syncState = () => {
      const c = map.getCenter();
      el.dataset.zoom = String(map.getZoom());
      el.dataset.center = `${c.lat.toFixed(4)},${c.lng.toFixed(4)}`;
    };
    syncState();
    map.on('moveend zoomend', syncState);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const st = useStore.getState();
      if (st.pickMode) {
        st.setDraft({ lat: +e.latlng.lat.toFixed(6), lng: +e.latlng.wrap().lng.toFixed(6), src: 'map' });
        st.setPickMode(false);
      }
    });
    map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      const st = useStore.getState();
      const lat = +e.latlng.lat.toFixed(6);
      const lng = +e.latlng.wrap().lng.toFixed(6);
      if (st.editor?.kind === 'place') st.setDraft({ lat, lng, src: 'map' });
      else st.openEditor({ kind: 'place', placeId: null, preset: { lat, lng } });
    });

    const ro = new ResizeObserver(() => map.invalidateSize({ debounceMoveend: true }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // ----- Fond de carte (avec bascule automatique vers un fournisseur de secours) -----
  const basemap = resolveBasemap(settings);
  useEffect(() => {
    const map = mapRef.current!;
    let layers: L.TileLayer[] = [];
    let cancelled = false;
    const apply = (key: TileKey) => {
      layers.forEach((l) => l.remove());
      const t = TILES[key];
      const base = L.tileLayer(t.url, { attribution: t.attribution, maxZoom: t.maxZoom, maxNativeZoom: t.maxZoom, crossOrigin: true });
      layers = [base];
      if (t.overlay) layers.push(L.tileLayer(t.overlay, { maxZoom: 20, maxNativeZoom: t.maxZoom, pane: 'overlayPane', crossOrigin: true }));
      layers.forEach((l) => l.addTo(map));
      containerRef.current!.dataset.basemap = key;
      if (t.fallback) {
        let ok = 0;
        let errors = 0;
        base.on('tileload', () => ok++);
        base.on('tileerror', () => {
          errors++;
          if (!cancelled && ok === 0 && errors >= 3) {
            cancelled = true;
            apply(t.fallback!);
          }
        });
      }
    };
    apply(basemap);
    return () => {
      cancelled = true;
      layers.forEach((l) => l.remove());
    };
  }, [basemap]);

  // ----- Marqueurs -----
  useEffect(() => {
    const map = mapRef.current!;
    const existing = markersRef.current;
    const seen = new Set<string>();
    for (const p of visible) {
      seen.add(p.id);
      const size = markerSize(p.durationHours, settings.markers);
      const selected = p.id === selectedPlaceId;
      const icon = placeIcon(p, size, settings.theme, selected);
      // Les petits marqueurs passent au-dessus des grands pour rester cliquables
      const z = (MARKER_SIZE_LIMITS.max - size) * 1000 + (selected ? 200000 : 0);
      const onClick = () => {
        useStore.getState().selectPlace(p.id);
        // Si le lieu se retrouve sous la fiche qui s'ouvre, on décale la carte
        requestAnimationFrame(() => {
          const el = containerRef.current;
          if (!el || !mapRef.current) return;
          const i = insets(el);
          const pt = mapRef.current.latLngToContainerPoint([p.lat, p.lng]);
          const w = el.clientWidth;
          if (pt.x > w - i.right - 30 || pt.x < i.left + 30) flyToVisible(mapRef.current, el, p.lat, p.lng, mapRef.current.getZoom());
        });
      };
      let m = existing.get(p.id);
      if (!m) {
        m = L.marker([p.lat, p.lng], { icon, zIndexOffset: z, title: p.name, riseOnHover: true, keyboard: true })
          .on('click', onClick)
          .addTo(map);
        m.bindTooltip('', { direction: 'top', offset: [0, -size / 2 - 2], className: 'wm-tooltip', opacity: 1 });
        existing.set(p.id, m);
      } else {
        m.setLatLng([p.lat, p.lng]);
        m.setIcon(icon);
        m.setZIndexOffset(z);
        m.off('click').on('click', onClick);
      }
      m.setTooltipContent(escapeHtml(p.name));
      const tt = m.getTooltip();
      if (tt) tt.options.offset = L.point(0, -size / 2 - 2);
    }
    for (const [id, m] of existing) {
      if (!seen.has(id)) {
        m.remove();
        existing.delete(id);
      }
    }
    containerRef.current!.dataset.markers = String(visible.length);
  }, [visible, settings.markers, settings.theme, selectedPlaceId]);

  // ----- Ajustement initial sur les lieux enregistrés -----
  useEffect(() => {
    if (!ready || fittedRef.current) return;
    fittedRef.current = true;
    if (places.length > 1) {
      const b = L.latLngBounds(places.map((p) => [p.lat, p.lng] as [number, number]));
      fitVisible(mapRef.current!, containerRef.current!, b, 6, false);
    } else if (places.length === 1) {
      flyToVisible(mapRef.current!, containerRef.current!, places[0].lat, places[0].lng, 6, false);
    }
  }, [ready, places]);

  // ----- Itinéraire du voyage filtré -----
  useEffect(() => {
    const map = mapRef.current!;
    routeRef.current?.remove();
    routeRef.current = null;
    if (!filters.tripId || !settings.showTripRoutes) return;
    const trip = trips.find((t) => t.id === filters.tripId);
    const pts = visible
      .filter((p) => p.tripId === filters.tripId)
      .sort((a, b) => (a.visitDate ?? '9999').localeCompare(b.visitDate ?? '9999') || a.createdAt.localeCompare(b.createdAt));
    if (pts.length < 2) return;
    routeRef.current = L.polyline(
      pts.map((p) => [p.lat, p.lng] as [number, number]),
      { color: trip?.color ?? '#338ced', weight: 2.5, opacity: 0.9, dashArray: '6 8', interactive: false, className: 'wm-route' },
    ).addTo(map);
  }, [filters.tripId, settings.showTripRoutes, trips, visible]);

  // ----- Marqueur provisoire (création / modification d'un lieu) -----
  useEffect(() => {
    const map = mapRef.current!;
    const active = editor?.kind === 'place' && draft;
    if (!active) {
      draftRef.current?.remove();
      draftRef.current = null;
      return;
    }
    if (!draftRef.current) {
      draftRef.current = L.marker([draft.lat, draft.lng], { icon: draftIcon, draggable: true, zIndexOffset: 500000, title: 'Emplacement du lieu (déplaçable)' })
        .on('dragend', (e) => {
          const ll = (e.target as L.Marker).getLatLng();
          useStore.getState().setDraft({ lat: +ll.lat.toFixed(6), lng: +ll.wrap().lng.toFixed(6), src: 'map' });
        })
        .addTo(map);
    } else {
      draftRef.current.setLatLng([draft.lat, draft.lng]);
    }
    if (draft.src === 'search' || (draft.src === 'form' && !map.getBounds().pad(-0.15).contains([draft.lat, draft.lng]))) {
      flyToVisible(map, containerRef.current!, draft.lat, draft.lng, Math.max(map.getZoom(), draft.src === 'search' ? 12 : 9));
    }
  }, [draft, editor]);

  // ----- Résultat de recherche mondiale -----
  useEffect(() => {
    const map = mapRef.current!;
    searchRef.current?.remove();
    searchRef.current = null;
    if (!searchPin) return;
    const div = document.createElement('div');
    div.className = 'wm-popup';
    const title = document.createElement('strong');
    title.textContent = searchPin.name;
    const sub = document.createElement('span');
    sub.textContent = searchPin.displayName;
    const btn = document.createElement('button');
    btn.className = 'btn btn--primary btn--sm';
    btn.textContent = 'Ajouter ce lieu';
    btn.onclick = () => {
      const st = useStore.getState();
      st.openEditor({
        kind: 'place',
        placeId: null,
        preset: { name: searchPin.name, country: searchPin.country, region: searchPin.region, lat: searchPin.lat, lng: searchPin.lng },
      });
      st.setSearchPin(null);
    };
    div.append(title, sub, btn);
    searchRef.current = L.marker([searchPin.lat, searchPin.lng], { icon: searchIcon, zIndexOffset: 400000 })
      .bindPopup(div, { closeButton: true, className: 'wm-leaflet-popup', autoPanPadding: [60, 60] })
      .addTo(map);
    searchRef.current.on('popupclose', () => {
      setTimeout(() => {
        if (useStore.getState().searchPin === searchPin) useStore.getState().setSearchPin(null);
      }, 0);
    });
    setTimeout(() => searchRef.current?.openPopup(), 50);
  }, [searchPin]);

  // ----- Commandes de navigation -----
  useEffect(() => {
    const map = mapRef.current!;
    if (!mapCommand) return;
    const el = containerRef.current!;
    if (mapCommand.type === 'world') map.flyTo(WORLD_VIEW, 2.5, { duration: 1 });
    else if (mapCommand.type === 'fly') flyToVisible(map, el, mapCommand.lat, mapCommand.lng, mapCommand.zoom ?? Math.max(map.getZoom(), 8));
    else if (mapCommand.type === 'fit') fitVisible(map, el, mapCommand.bounds, mapCommand.maxZoom ?? 12);
  }, [mapCommand]);

  return <div ref={containerRef} className={`map${pickMode ? ' map--picking' : ''}`} data-testid="map" />;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
