import { create } from 'zustand';
import type { GeocodeResult, Media, Place, PlaceFields, Trip, TripFields } from '@shared/types.ts';
import { DEFAULT_SETTINGS, normalizeSettings, type Settings } from '@shared/settings.ts';
import { api, ApiError, type UploadOwner } from './api.ts';
import { makeThumbnail } from './lib/media.ts';

export type Panel = 'dashboard' | 'trips' | 'fpv' | 'favorites' | 'settings' | null;
export type Editor =
  | { kind: 'place'; placeId: string | null; preset?: Partial<PlaceFields> }
  | { kind: 'trip'; tripId: string | null }
  | null;
export type MapCommand =
  | { id: number; type: 'fly'; lat: number; lng: number; zoom?: number }
  | { id: number; type: 'fit'; bounds: [[number, number], [number, number]]; maxZoom?: number }
  | { id: number; type: 'world' };
export interface Draft {
  lat: number;
  lng: number;
  src: 'map' | 'form' | 'search';
}
export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
}
export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  resolve: (ok: boolean) => void;
}
export interface Filters {
  tripId: string | null;
  favoritesOnly: boolean;
}

interface State {
  ready: boolean;
  loadError: string | null;
  places: Place[];
  trips: Trip[];
  settings: Settings;

  panel: Panel;
  sidebarCollapsed: boolean;
  selectedPlaceId: string | null;
  tripDetailId: string | null;
  editor: Editor;
  editorNonce: number;
  pickMode: boolean;
  draft: Draft | null;
  filters: Filters;
  mapCommand: MapCommand | null;
  searchPin: GeocodeResult | null;
  lightbox: { media: Media[]; index: number } | null;
  toasts: Toast[];
  confirmRequest: ConfirmRequest | null;
  dataDir: string;

  load: () => Promise<void>;
  setPanel: (p: Panel) => void;
  togglePanel: (p: Exclude<Panel, null>) => void;
  toggleSidebar: () => void;
  selectPlace: (id: string | null, opts?: { fly?: boolean }) => void;
  openTrip: (id: string | null) => void;
  openEditor: (e: Editor) => void;
  closeEditor: () => void;
  setPickMode: (on: boolean) => void;
  setDraft: (d: Draft | null) => void;
  setFilters: (f: Partial<Filters>) => void;
  showTripOnMap: (tripId: string) => void;
  command: (c: Omit<MapCommand, 'id'> & Record<string, unknown>) => void;
  setSearchPin: (r: GeocodeResult | null) => void;
  openLightbox: (media: Media[], index: number) => void;
  closeLightbox: () => void;
  toast: (message: string, kind?: Toast['kind']) => void;
  dismissToast: (id: number) => void;
  confirm: (req: Omit<ConfirmRequest, 'resolve'>) => Promise<boolean>;

  savePlace: (id: string | null, fields: PlaceFields) => Promise<Place>;
  deletePlace: (id: string) => Promise<void>;
  toggleFavorite: (id: string) => Promise<void>;
  uploadFiles: (owner: UploadOwner, files: File[], onProgress?: (done: number, total: number) => void) => Promise<number>;
  deleteMedia: (m: Media) => Promise<void>;
  saveTrip: (id: string | null, fields: TripFields) => Promise<Trip>;
  deleteTrip: (id: string) => Promise<void>;
  setTripPlaces: (tripId: string, placeIds: string[]) => Promise<void>;
  updateSettings: (patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) => void;
  replaceSettings: (s: Settings) => void;
  reloadAll: () => Promise<void>;
}

let cmdId = 0;
let toastId = 0;
let settingsTimer: ReturnType<typeof setTimeout> | undefined;

const errMsg = (e: unknown) => (e instanceof ApiError || e instanceof Error ? e.message : String(e));

export const useStore = create<State>()((set, get) => ({
  ready: false,
  loadError: null,
  places: [],
  trips: [],
  settings: DEFAULT_SETTINGS,
  panel: 'dashboard',
  sidebarCollapsed: localStorage.getItem('wm.sidebarCollapsed') === '1',
  selectedPlaceId: null,
  tripDetailId: null,
  editor: null,
  editorNonce: 0,
  pickMode: false,
  draft: null,
  filters: { tripId: null, favoritesOnly: false },
  mapCommand: null,
  searchPin: null,
  lightbox: null,
  toasts: [],
  confirmRequest: null,
  dataDir: '',

  load: async () => {
    try {
      const [places, trips, settings, health] = await Promise.all([api.listPlaces(), api.listTrips(), api.getSettings(), api.health()]);
      set({ places, trips, settings: normalizeSettings(settings), dataDir: health.dataDir, ready: true, loadError: null });
    } catch (e) {
      set({ loadError: errMsg(e), ready: false });
    }
  },
  reloadAll: async () => {
    const [places, trips, settings] = await Promise.all([api.listPlaces(), api.listTrips(), api.getSettings()]);
    set({ places, trips, settings: normalizeSettings(settings), selectedPlaceId: null, tripDetailId: null, editor: null, filters: { tripId: null, favoritesOnly: false } });
  },

  setPanel: (panel) => set({ panel }),
  togglePanel: (p) => set((s) => ({ panel: s.panel === p ? null : p, tripDetailId: p === 'trips' ? s.tripDetailId : s.tripDetailId })),
  toggleSidebar: () =>
    set((s) => {
      localStorage.setItem('wm.sidebarCollapsed', s.sidebarCollapsed ? '0' : '1');
      return { sidebarCollapsed: !s.sidebarCollapsed };
    }),
  selectPlace: (id, opts) => {
    set({ selectedPlaceId: id, editor: id ? null : get().editor, pickMode: false });
    if (id && opts?.fly) {
      const p = get().places.find((x) => x.id === id);
      if (p) get().command({ type: 'fly', lat: p.lat, lng: p.lng, zoom: 10 });
    }
  },
  openTrip: (id) => set({ tripDetailId: id, panel: 'trips' }),
  openEditor: (editor) => {
    let draft: Draft | null = null;
    if (editor?.kind === 'place') {
      const p = editor.placeId ? get().places.find((x) => x.id === editor.placeId) : null;
      const lat = p?.lat ?? editor.preset?.lat;
      const lng = p?.lng ?? editor.preset?.lng;
      if (lat != null && lng != null) draft = { lat, lng, src: 'search' };
    }
    set({ editor, editorNonce: get().editorNonce + 1, draft, pickMode: false, selectedPlaceId: editor?.kind === 'place' ? null : get().selectedPlaceId });
  },
  closeEditor: () => set({ editor: null, draft: null, pickMode: false }),
  setPickMode: (pickMode) => set({ pickMode }),
  setDraft: (draft) => set({ draft }),
  setFilters: (f) => set((s) => ({ filters: { ...s.filters, ...f } })),
  showTripOnMap: (tripId) => {
    set((s) => ({ filters: { ...s.filters, tripId } }));
    const pts = get().places.filter((p) => p.tripId === tripId);
    if (pts.length === 1) get().command({ type: 'fly', lat: pts[0].lat, lng: pts[0].lng, zoom: 9 });
    else if (pts.length > 1) {
      const lats = pts.map((p) => p.lat);
      const lngs = pts.map((p) => p.lng);
      get().command({ type: 'fit', bounds: [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]], maxZoom: 11 });
    }
  },
  command: (c) => set({ mapCommand: { ...(c as any), id: ++cmdId } }),
  setSearchPin: (searchPin) => set({ searchPin }),
  openLightbox: (media, index) => set({ lightbox: { media, index } }),
  closeLightbox: () => set({ lightbox: null }),
  toast: (message, kind = 'info') => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, kind }] }));
    setTimeout(() => get().dismissToast(id), kind === 'error' ? 6000 : 3500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  confirm: (req) =>
    new Promise<boolean>((resolve) => {
      set({
        confirmRequest: {
          ...req,
          resolve: (ok) => {
            set({ confirmRequest: null });
            resolve(ok);
          },
        },
      });
    }),

  savePlace: async (id, fields) => {
    const saved = id ? await api.updatePlace(id, fields) : await api.createPlace(fields);
    set((s) => ({ places: id ? s.places.map((p) => (p.id === id ? saved : p)) : [...s.places, saved] }));
    return saved;
  },
  deletePlace: async (id) => {
    await api.deletePlace(id);
    set((s) => ({ places: s.places.filter((p) => p.id !== id), selectedPlaceId: s.selectedPlaceId === id ? null : s.selectedPlaceId }));
  },
  toggleFavorite: async (id) => {
    const p = get().places.find((x) => x.id === id);
    if (!p) return;
    try {
      const saved = await api.setFavorite(id, !p.favorite);
      set((s) => ({ places: s.places.map((x) => (x.id === id ? saved : x)) }));
    } catch (e) {
      get().toast(errMsg(e), 'error');
    }
  },
  uploadFiles: async (owner, files, onProgress) => {
    let ok = 0;
    for (let i = 0; i < files.length; i++) {
      onProgress?.(i, files.length);
      try {
        const thumb = await makeThumbnail(files[i]);
        const media = await api.uploadMedia(files[i], thumb, owner);
        ok++;
        set((s) =>
          owner.placeId
            ? { places: s.places.map((p) => (p.id === owner.placeId ? { ...p, media: [...p.media, media] } : p)) }
            : { trips: s.trips.map((t) => (t.id === owner.tripId ? { ...t, media: [...t.media, media] } : t)) },
        );
      } catch (e) {
        get().toast(errMsg(e), 'error');
      }
    }
    onProgress?.(files.length, files.length);
    return ok;
  },
  deleteMedia: async (m) => {
    await api.deleteMedia(m.id);
    set((s) => ({
      places: s.places.map((p) => (p.id === m.placeId ? { ...p, media: p.media.filter((x) => x.id !== m.id) } : p)),
      trips: s.trips.map((t) => (t.id === m.tripId ? { ...t, media: t.media.filter((x) => x.id !== m.id) } : t)),
    }));
  },
  saveTrip: async (id, fields) => {
    const saved = id ? await api.updateTrip(id, fields) : await api.createTrip(fields);
    set((s) => ({ trips: id ? s.trips.map((t) => (t.id === id ? saved : t)) : [saved, ...s.trips] }));
    return saved;
  },
  deleteTrip: async (id) => {
    await api.deleteTrip(id);
    set((s) => ({
      trips: s.trips.filter((t) => t.id !== id),
      places: s.places.map((p) => (p.tripId === id ? { ...p, tripId: null } : p)),
      filters: s.filters.tripId === id ? { ...s.filters, tripId: null } : s.filters,
      tripDetailId: s.tripDetailId === id ? null : s.tripDetailId,
    }));
  },
  setTripPlaces: async (tripId, placeIds) => {
    await api.setTripPlaces(tripId, placeIds);
    const ids = new Set(placeIds);
    set((s) => ({
      places: s.places.map((p) => (ids.has(p.id) ? { ...p, tripId } : p.tripId === tripId ? { ...p, tripId: null } : p)),
    }));
  },
  updateSettings: (patch) => {
    const current = get().settings;
    const next = normalizeSettings({ ...current, ...(typeof patch === 'function' ? patch(current) : patch) });
    set({ settings: next });
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(() => {
      api.saveSettings(get().settings).catch((e) => get().toast(`Paramètres non enregistrés : ${errMsg(e)}`, 'error'));
    }, 250);
  },
  replaceSettings: (settings) => set({ settings }),
}));

/** Lieux visibles sur la carte selon les filtres et les catégories actives. */
export function filterPlaces(places: Place[], settings: Settings, filters: Filters): Place[] {
  const cats = new Set(settings.visibleCategories);
  return places.filter(
    (p) => cats.has(p.category) && (!filters.favoritesOnly || p.favorite) && (!filters.tripId || p.tripId === filters.tripId),
  );
}

export { errMsg };
