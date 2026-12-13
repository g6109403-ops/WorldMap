import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { Media, Place, Trip } from '../shared/types.ts';
import { normalizeSettings, type Settings } from '../shared/settings.ts';
import type { PlaceInput, TripInput } from './schemas.ts';
import { transaction } from './db.ts';

type Row = Record<string, any>;

const now = () => new Date().toISOString();

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function mapMedia(r: Row): Media {
  return {
    id: r.id,
    placeId: r.place_id ?? null,
    tripId: r.trip_id ?? null,
    filename: r.filename,
    thumbFilename: r.thumb_filename ?? null,
    originalName: r.original_name,
    mime: r.mime,
    kind: r.kind,
    size: r.size,
    position: r.position,
    createdAt: r.created_at,
  };
}

function parseRisks(v: string): string[] {
  try {
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function mapPlace(r: Row, media: Media[]): Place {
  return {
    id: r.id,
    name: r.name,
    country: r.country,
    region: r.region,
    category: r.category,
    lat: r.lat,
    lng: r.lng,
    description: r.description,
    visitDate: r.visit_date ?? null,
    durationHours: r.duration_hours ?? null,
    notes: r.notes,
    favorite: !!r.favorite,
    tripId: r.trip_id ?? null,
    fpvDifficulty: r.fpv_difficulty ?? null,
    fpvSpotType: r.fpv_spot_type ?? null,
    fpvRisks: parseRisks(r.fpv_risks),
    fpvRiskNotes: r.fpv_risk_notes,
    fpvLastFlight: r.fpv_last_flight ?? null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    media,
  };
}

function mapTrip(r: Row, media: Media[]): Trip {
  return {
    id: r.id,
    name: r.name,
    destinations: r.destinations,
    startDate: r.start_date ?? null,
    endDate: r.end_date ?? null,
    description: r.description,
    color: r.color,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    media,
  };
}

function placeParams(p: PlaceInput) {
  const isFpv = p.category === 'fpv';
  return {
    name: p.name,
    country: p.country,
    region: p.region,
    category: p.category,
    lat: p.lat,
    lng: p.lng,
    description: p.description,
    visit_date: p.visitDate,
    duration_hours: p.durationHours,
    notes: p.notes,
    favorite: p.favorite ? 1 : 0,
    trip_id: p.tripId,
    fpv_difficulty: isFpv ? p.fpvDifficulty : null,
    fpv_spot_type: isFpv ? p.fpvSpotType : null,
    fpv_risks: JSON.stringify(isFpv ? [...new Set(p.fpvRisks)] : []),
    fpv_risk_notes: isFpv ? p.fpvRiskNotes : '',
    fpv_last_flight: isFpv ? p.fpvLastFlight : null,
  };
}

const PLACE_COLS = Object.keys(placeParams({ category: 'autre', fpvRisks: [] } as unknown as PlaceInput));

export class Repo {
  db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
  }

  // ---------- Médias ----------
  private mediaBy(column: 'place_id' | 'trip_id'): Map<string, Media[]> {
    const rows = this.db.prepare(`SELECT * FROM media WHERE ${column} IS NOT NULL ORDER BY position, created_at`).all() as Row[];
    const map = new Map<string, Media[]>();
    for (const r of rows) {
      const key = r[column] as string;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(mapMedia(r));
    }
    return map;
  }

  getMedia(id: string): Media | null {
    const r = this.db.prepare('SELECT * FROM media WHERE id = ?').get(id) as Row | undefined;
    return r ? mapMedia(r) : null;
  }

  addMedia(m: Omit<Media, 'id' | 'createdAt' | 'position'>): Media {
    const id = randomUUID();
    const owner = m.placeId ? ['place_id', m.placeId] : ['trip_id', m.tripId];
    const { pos } = this.db
      .prepare(`SELECT COALESCE(MAX(position), -1) + 1 AS pos FROM media WHERE ${owner[0]} = ?`)
      .get(owner[1]) as { pos: number };
    this.db
      .prepare(
        `INSERT INTO media (id, place_id, trip_id, filename, thumb_filename, original_name, mime, kind, size, position, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, m.placeId, m.tripId, m.filename, m.thumbFilename, m.originalName, m.mime, m.kind, m.size, pos, now());
    return this.getMedia(id)!;
  }

  deleteMedia(id: string): Media | null {
    const m = this.getMedia(id);
    if (m) this.db.prepare('DELETE FROM media WHERE id = ?').run(id);
    return m;
  }

  allMediaFiles(): Set<string> {
    const rows = this.db.prepare('SELECT filename, thumb_filename FROM media').all() as Row[];
    const set = new Set<string>();
    for (const r of rows) {
      set.add(r.filename);
      if (r.thumb_filename) set.add(r.thumb_filename);
    }
    return set;
  }

  private mediaFilesOf(where: string, id: string): string[] {
    const rows = this.db.prepare(`SELECT filename, thumb_filename FROM media WHERE ${where} = ?`).all(id) as Row[];
    return rows.flatMap((r) => [r.filename, r.thumb_filename].filter(Boolean));
  }

  // ---------- Lieux ----------
  listPlaces(): Place[] {
    const media = this.mediaBy('place_id');
    const rows = this.db.prepare('SELECT * FROM places ORDER BY created_at').all() as Row[];
    return rows.map((r) => mapPlace(r, media.get(r.id) ?? []));
  }

  getPlace(id: string): Place | null {
    const r = this.db.prepare('SELECT * FROM places WHERE id = ?').get(id) as Row | undefined;
    if (!r) return null;
    const media = (this.db.prepare('SELECT * FROM media WHERE place_id = ? ORDER BY position, created_at').all(id) as Row[]).map(mapMedia);
    return mapPlace(r, media);
  }

  private assertTrip(tripId: string | null) {
    if (tripId && !this.db.prepare('SELECT 1 FROM trips WHERE id = ?').get(tripId)) {
      throw new HttpError(400, 'Voyage introuvable');
    }
  }

  createPlace(input: PlaceInput): Place {
    this.assertTrip(input.tripId);
    const id = randomUUID();
    const ts = now();
    const params = { id, ...placeParams(input), created_at: ts, updated_at: ts };
    const cols = Object.keys(params);
    this.db.prepare(`INSERT INTO places (${cols.join(', ')}) VALUES (${cols.map((c) => '$' + c).join(', ')})`).run(params);
    return this.getPlace(id)!;
  }

  updatePlace(id: string, input: PlaceInput): Place {
    if (!this.getPlace(id)) throw new HttpError(404, 'Lieu introuvable');
    this.assertTrip(input.tripId);
    const params = { id, ...placeParams(input), updated_at: now() };
    const sets = [...PLACE_COLS, 'updated_at'].map((c) => `${c} = $${c}`).join(', ');
    this.db.prepare(`UPDATE places SET ${sets} WHERE id = $id`).run(params);
    return this.getPlace(id)!;
  }

  setFavorite(id: string, favorite: boolean): Place {
    const res = this.db.prepare('UPDATE places SET favorite = ?, updated_at = ? WHERE id = ?').run(favorite ? 1 : 0, now(), id);
    if (!res.changes) throw new HttpError(404, 'Lieu introuvable');
    return this.getPlace(id)!;
  }

  /** Supprime le lieu et renvoie les fichiers médias à effacer du disque. */
  deletePlace(id: string): string[] {
    return transaction(this.db, () => {
      const files = this.mediaFilesOf('place_id', id);
      const res = this.db.prepare('DELETE FROM places WHERE id = ?').run(id);
      if (!res.changes) throw new HttpError(404, 'Lieu introuvable');
      return files;
    });
  }

  // ---------- Voyages ----------
  listTrips(): Trip[] {
    const media = this.mediaBy('trip_id');
    const rows = this.db.prepare('SELECT * FROM trips ORDER BY COALESCE(start_date, created_at) DESC').all() as Row[];
    return rows.map((r) => mapTrip(r, media.get(r.id) ?? []));
  }

  getTrip(id: string): Trip | null {
    const r = this.db.prepare('SELECT * FROM trips WHERE id = ?').get(id) as Row | undefined;
    if (!r) return null;
    const media = (this.db.prepare('SELECT * FROM media WHERE trip_id = ? ORDER BY position, created_at').all(id) as Row[]).map(mapMedia);
    return mapTrip(r, media);
  }

  createTrip(t: TripInput): Trip {
    const id = randomUUID();
    const ts = now();
    this.db
      .prepare(
        `INSERT INTO trips (id, name, destinations, start_date, end_date, description, color, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, t.name, t.destinations, t.startDate, t.endDate, t.description, t.color, ts, ts);
    return this.getTrip(id)!;
  }

  updateTrip(id: string, t: TripInput): Trip {
    const res = this.db
      .prepare(
        `UPDATE trips SET name = ?, destinations = ?, start_date = ?, end_date = ?, description = ?, color = ?, updated_at = ? WHERE id = ?`,
      )
      .run(t.name, t.destinations, t.startDate, t.endDate, t.description, t.color, now(), id);
    if (!res.changes) throw new HttpError(404, 'Voyage introuvable');
    return this.getTrip(id)!;
  }

  /** Définit exactement la liste des lieux rattachés au voyage. */
  setTripPlaces(id: string, placeIds: string[]): void {
    if (!this.getTrip(id)) throw new HttpError(404, 'Voyage introuvable');
    transaction(this.db, () => {
      const ts = now();
      this.db.prepare('UPDATE places SET trip_id = NULL, updated_at = ? WHERE trip_id = ?').run(ts, id);
      const stmt = this.db.prepare('UPDATE places SET trip_id = ?, updated_at = ? WHERE id = ?');
      for (const pid of placeIds) stmt.run(id, ts, pid);
    });
  }

  deleteTrip(id: string): string[] {
    return transaction(this.db, () => {
      const files = this.mediaFilesOf('trip_id', id);
      const res = this.db.prepare('DELETE FROM trips WHERE id = ?').run(id);
      if (!res.changes) throw new HttpError(404, 'Voyage introuvable');
      return files;
    });
  }

  // ---------- Paramètres ----------
  getSettings(): Settings {
    const r = this.db.prepare("SELECT value FROM settings WHERE key = 'app'").get() as Row | undefined;
    let raw: unknown = {};
    if (r) {
      try {
        raw = JSON.parse(r.value);
      } catch {
        raw = {};
      }
    }
    return normalizeSettings(raw);
  }

  saveSettings(raw: unknown): Settings {
    const s = normalizeSettings(raw);
    this.db
      .prepare("INSERT INTO settings (key, value) VALUES ('app', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(JSON.stringify(s));
    return s;
  }

  // ---------- Import ----------
  /** Insère ou met à jour (par id) des voyages, lieux et médias complets, en conservant leurs identifiants. */
  upsertAll(trips: Trip[], places: Place[]): void {
    const tripStmt = this.db.prepare(
      `INSERT INTO trips (id, name, destinations, start_date, end_date, description, color, created_at, updated_at)
       VALUES ($id, $name, $destinations, $start_date, $end_date, $description, $color, $created_at, $updated_at)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, destinations = excluded.destinations, start_date = excluded.start_date,
         end_date = excluded.end_date, description = excluded.description, color = excluded.color,
         created_at = excluded.created_at, updated_at = excluded.updated_at`,
    );
    for (const t of trips) {
      tripStmt.run({
        id: t.id,
        name: t.name,
        destinations: t.destinations,
        start_date: t.startDate,
        end_date: t.endDate,
        description: t.description,
        color: t.color,
        created_at: t.createdAt,
        updated_at: t.updatedAt,
      });
    }
    const cols = ['id', ...PLACE_COLS, 'created_at', 'updated_at'];
    const placeStmt = this.db.prepare(
      `INSERT INTO places (${cols.join(', ')}) VALUES (${cols.map((c) => '$' + c).join(', ')})
       ON CONFLICT(id) DO UPDATE SET ${cols.slice(1).map((c) => `${c} = excluded.${c}`).join(', ')}`,
    );
    const tripIds = new Set((this.db.prepare('SELECT id FROM trips').all() as Row[]).map((r) => r.id));
    for (const p of places) {
      const tripId = p.tripId && tripIds.has(p.tripId) ? p.tripId : null;
      placeStmt.run({
        id: p.id,
        ...placeParams({ ...p, tripId } as PlaceInput),
        created_at: p.createdAt,
        updated_at: p.updatedAt,
      });
    }
    const mediaStmt = this.db.prepare(
      `INSERT INTO media (id, place_id, trip_id, filename, thumb_filename, original_name, mime, kind, size, position, created_at)
       VALUES ($id, $place_id, $trip_id, $filename, $thumb_filename, $original_name, $mime, $kind, $size, $position, $created_at)
       ON CONFLICT(id) DO UPDATE SET place_id = excluded.place_id, trip_id = excluded.trip_id, filename = excluded.filename,
         thumb_filename = excluded.thumb_filename, original_name = excluded.original_name, mime = excluded.mime,
         kind = excluded.kind, size = excluded.size, position = excluded.position, created_at = excluded.created_at`,
    );
    const allMedia = [
      ...places.flatMap((p) => p.media.map((m) => ({ ...m, placeId: p.id, tripId: null }))),
      ...trips.flatMap((t) => t.media.map((m) => ({ ...m, placeId: null, tripId: t.id }))),
    ];
    for (const m of allMedia) {
      mediaStmt.run({
        id: m.id,
        place_id: m.placeId,
        trip_id: m.tripId,
        filename: m.filename,
        thumb_filename: m.thumbFilename,
        original_name: m.originalName,
        mime: m.mime,
        kind: m.kind,
        size: m.size,
        position: m.position,
        created_at: m.createdAt,
      });
    }
  }

  clearAll(): void {
    this.db.exec('DELETE FROM media; DELETE FROM places; DELETE FROM trips;');
  }
}
