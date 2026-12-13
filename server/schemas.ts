import { z } from 'zod';
import { CATEGORY_IDS } from '../shared/categories.ts';

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ')
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const text = (max: number) => z.string().max(max).optional().transform((v) => (v ?? '').trim());

export const placeInputSchema = z.object({
  name: z.string().trim().min(1, 'Le nom est obligatoire').max(200),
  country: text(120),
  region: text(200),
  category: z.enum(CATEGORY_IDS as [string, ...string[]]),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  description: text(20000),
  visitDate: isoDate,
  durationHours: z.number().min(0).max(24 * 365 * 20).nullable().optional().transform((v) => (v ? v : null)),
  notes: text(20000),
  favorite: z.boolean().optional().default(false),
  tripId: z.string().nullable().optional().transform((v) => v || null),
  fpvDifficulty: z.number().int().min(1).max(5).nullable().optional().transform((v) => v ?? null),
  fpvSpotType: z.string().max(80).nullable().optional().transform((v) => v || null),
  fpvRisks: z.array(z.string().trim().min(1).max(80)).max(40).optional().default([]),
  fpvRiskNotes: text(5000),
  fpvLastFlight: isoDate,
});

export type PlaceInput = z.output<typeof placeInputSchema>;

export const tripInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Le nom du voyage est obligatoire').max(200),
    destinations: text(500),
    startDate: isoDate,
    endDate: isoDate,
    description: text(20000),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#338ced'),
  })
  .refine((t) => !t.startDate || !t.endDate || t.startDate <= t.endDate, {
    message: 'La date de fin doit être postérieure à la date de début',
    path: ['endDate'],
  });

export type TripInput = z.output<typeof tripInputSchema>;

export const tripPlacesSchema = z.object({ placeIds: z.array(z.string()).max(10000) });

const mediaSchema = z.object({
  id: z.string().min(1),
  placeId: z.string().nullable(),
  tripId: z.string().nullable(),
  filename: z.string().regex(/^[\w.-]+$/),
  thumbFilename: z.string().regex(/^[\w.-]+$/).nullable(),
  originalName: z.string(),
  mime: z.string(),
  kind: z.enum(['photo', 'video']),
  size: z.number(),
  position: z.number(),
  createdAt: z.string(),
});

const stamps = { id: z.string().min(1), createdAt: z.string(), updatedAt: z.string(), media: z.array(mediaSchema).default([]) };

export const backupSchema = z.object({
  app: z.literal('WorldMap'),
  format: z.literal(1),
  exportedAt: z.string(),
  places: z.array(z.object({ ...placeInputSchema.shape, ...stamps })),
  trips: z.array(z.object({ ...tripInputSchema.shape, ...stamps })),
  settings: z.unknown().optional(),
});

export type BackupInput = z.output<typeof backupSchema>;
