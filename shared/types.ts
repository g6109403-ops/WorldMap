export type CategoryId = 'voyage' | 'fpv' | 'paysage' | 'touristique' | 'autre';
export type MediaKind = 'photo' | 'video';

export interface Media {
  id: string;
  placeId: string | null;
  tripId: string | null;
  filename: string;
  thumbFilename: string | null;
  originalName: string;
  mime: string;
  kind: MediaKind;
  size: number;
  position: number;
  createdAt: string;
}

export interface PlaceFields {
  name: string;
  country: string;
  region: string;
  category: CategoryId;
  lat: number;
  lng: number;
  description: string;
  /** ISO date YYYY-MM-DD */
  visitDate: string | null;
  /** Temps passé sur place, en heures */
  durationHours: number | null;
  notes: string;
  favorite: boolean;
  tripId: string | null;
  /** Champs spécifiques aux spots FPV (ignorés pour les autres catégories) */
  fpvDifficulty: number | null;
  fpvSpotType: string | null;
  fpvRisks: string[];
  fpvRiskNotes: string;
  fpvLastFlight: string | null;
}

export interface Place extends PlaceFields {
  id: string;
  createdAt: string;
  updatedAt: string;
  media: Media[];
}

export interface TripFields {
  name: string;
  destinations: string;
  startDate: string | null;
  endDate: string | null;
  description: string;
  color: string;
}

export interface Trip extends TripFields {
  id: string;
  createdAt: string;
  updatedAt: string;
  media: Media[];
}

export interface BackupData {
  app: 'WorldMap';
  format: 1;
  exportedAt: string;
  places: Place[];
  trips: Trip[];
  settings: unknown;
}

export interface ImportSummary {
  mode: 'replace' | 'merge';
  places: number;
  trips: number;
  media: number;
  missingMedia: number;
  safetyBackup: string | null;
}

export interface GeocodeResult {
  name: string;
  displayName: string;
  lat: number;
  lng: number;
  country: string;
  countryCode: string;
  region: string;
  city: string;
  bbox: [number, number, number, number] | null;
  type: string;
}
