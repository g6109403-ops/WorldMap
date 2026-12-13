import type { GeocodeResult, ImportSummary, Media, Place, PlaceFields, Trip, TripFields } from '@shared/types.ts';
import type { Settings } from '@shared/settings.ts';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, "Impossible de joindre le serveur WorldMap. L'application est-elle lancée ?");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Erreur ${res.status}`);
  return data as T;
}

export interface UploadOwner {
  placeId?: string;
  tripId?: string;
}

function uploadMedia(file: File, thumb: Blob | null, owner: UploadOwner, onProgress?: (ratio: number) => void): Promise<Media> {
  const params = new URLSearchParams({ name: file.name });
  if (owner.placeId) params.set('placeId', owner.placeId);
  if (owner.tripId) params.set('tripId', owner.tripId);
  const fd = new FormData();
  fd.append('file', file, file.name);
  if (thumb) fd.append('thumb', thumb, 'thumb.jpg');
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/media?${params}`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () => {
      let data: any;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = undefined;
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(xhr.status, data?.error ?? `Échec de l'envoi de ${file.name}`));
    };
    xhr.onerror = () => reject(new ApiError(0, `Échec de l'envoi de ${file.name}`));
    xhr.send(fd);
  });
}

export const api = {
  health: () => request<{ ok: boolean; version: string; dataDir: string }>('GET', '/api/health'),
  heartbeat: () => request<void>('POST', '/api/heartbeat'),
  listPlaces: () => request<Place[]>('GET', '/api/places'),
  createPlace: (p: PlaceFields) => request<Place>('POST', '/api/places', p),
  updatePlace: (id: string, p: PlaceFields) => request<Place>('PUT', `/api/places/${id}`, p),
  setFavorite: (id: string, favorite: boolean) => request<Place>('PATCH', `/api/places/${id}/favorite`, { favorite }),
  deletePlace: (id: string) => request<void>('DELETE', `/api/places/${id}`),
  listTrips: () => request<Trip[]>('GET', '/api/trips'),
  createTrip: (t: TripFields) => request<Trip>('POST', '/api/trips', t),
  updateTrip: (id: string, t: TripFields) => request<Trip>('PUT', `/api/trips/${id}`, t),
  setTripPlaces: (id: string, placeIds: string[]) => request<void>('PUT', `/api/trips/${id}/places`, { placeIds }),
  deleteTrip: (id: string) => request<void>('DELETE', `/api/trips/${id}`),
  uploadMedia,
  deleteMedia: (id: string) => request<void>('DELETE', `/api/media/${id}`),
  getSettings: () => request<Settings>('GET', '/api/settings'),
  saveSettings: (s: Settings) => request<Settings>('PUT', '/api/settings', s),
  geocodeSearch: (q: string, signal?: AbortSignal) =>
    request<GeocodeResult[]>('GET', `/api/geocode/search?q=${encodeURIComponent(q)}`, undefined, signal),
  geocodeReverse: (lat: number, lng: number) => request<GeocodeResult | null>('GET', `/api/geocode/reverse?lat=${lat}&lng=${lng}`),
  importBackup: async (file: File, mode: 'replace' | 'merge'): Promise<ImportSummary> => {
    const res = await fetch(`/api/import?mode=${mode}`, { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.error ?? "Échec de l'import");
    return data;
  },
  openDataDir: () => request<{ dataDir: string }>('POST', '/api/open-data-dir'),
};

export const mediaUrl = (filename: string) => `/media/${encodeURIComponent(filename)}`;
export const thumbUrl = (m: Media) => mediaUrl(m.thumbFilename ?? m.filename);
