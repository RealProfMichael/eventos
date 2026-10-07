import { z } from 'zod';
import { DataSources } from '../enums';
import { isoDateTime, validQueryRange } from './common';

export const BuildingSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  source: z.enum(DataSources),
});
export type Building = z.infer<typeof BuildingSchema>;

export const RoomSchema = z.object({
  id: z.string(),
  buildingId: z.string(),
  buildingCode: z.string(),
  code: z.string(),
  type: z.string(),
  capacity: z.number().int(),
  floor: z.string().nullable(),
  department: z.string().nullable(),
  note: z.string().nullable(),
  features: z.array(z.string()),
  requiresApproval: z.boolean(),
  isActive: z.boolean(),
  source: z.enum(DataSources),
});
export type Room = z.infer<typeof RoomSchema>;

export const RoomQuerySchema = z.object({
  buildingId: z.string().optional(),
  buildingCode: z.string().optional(),
  minCapacity: z.coerce.number().int().min(1).optional(),
  type: z.string().optional(),
  feature: z.string().optional(),
  q: z.string().optional(),
});
export type RoomQuery = z.infer<typeof RoomQuerySchema>;

/** Jedna položka obsazenosti místnosti (rozvrh STAG, rezervace nebo blokace). */
export const OccupancyItemSchema = z.object({
  kind: z.enum(['SCHEDULE', 'RESERVATION', 'BLOCK']),
  title: z.string(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  refId: z.string(),
});
export type OccupancyItem = z.infer<typeof OccupancyItemSchema>;

export const OccupancyQuerySchema = z
  .object({
    from: isoDateTime,
    to: isoDateTime,
  })
  .refine(validQueryRange, { message: 'Začátek musí být před koncem', path: ['to'] });
export type OccupancyQuery = z.infer<typeof OccupancyQuerySchema>;

/** Empty occupancy is only meaningful when the requested period has been imported. */
export const ScheduleCoverageSchema = z.object({
  verified: z.boolean(),
  coveredFrom: isoDateTime.nullable(),
  coveredTo: isoDateTime.nullable(),
  syncedAt: isoDateTime.nullable(),
  source: z.enum(['LIVE', 'FIXTURE']).nullable(),
});
export type ScheduleCoverage = z.infer<typeof ScheduleCoverageSchema>;
export const OccupancyResponseSchema = z.object({
  items: z.array(OccupancyItemSchema),
  coverage: ScheduleCoverageSchema,
});
export type OccupancyResponse = z.infer<typeof OccupancyResponseSchema>;
