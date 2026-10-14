import { z } from 'zod';
import { isoDateTime, validTimeRange } from './common';
import { RoomSchema, OccupancyItemSchema, ScheduleCoverageSchema } from './catalog';

/**
 * Hledání volných místností (UC1, MCP tool find_available_rooms).
 * Příklad: "ve středu 13:00–16:00 pro 50 lidí" =>
 *   { minCapacity: 50, windowStart: "...T11:00Z", windowEnd: "...T14:00Z" }
 * Pokud durationMinutes chybí, hledá se volno přes celé okno.
 */
export const AvailabilitySearchSchema = z
  .object({
    minCapacity: z.number().int().min(1).max(2_147_483_647),
    windowStart: isoDateTime,
    windowEnd: isoDateTime,
    durationMinutes: z.number().int().min(15).optional(),
    buildingCodes: z.array(z.string()).optional(),
    features: z.array(z.string()).optional(),
    roomType: z.string().optional(),
    limit: z.number().int().min(1).max(50).default(10),
  })
  .superRefine((r, ctx) => {
    const minutes = (Date.parse(r.windowEnd) - Date.parse(r.windowStart)) / 60_000;
    if (minutes <= 0)
      ctx.addIssue({ code: 'custom', message: 'Začátek musí být před koncem', path: ['windowEnd'] });
    if (minutes > 31 * 24 * 60)
      ctx.addIssue({ code: 'custom', message: 'Hledejte nejvýše v období 31 dnů', path: ['windowEnd'] });
    if (r.durationMinutes && r.durationMinutes > minutes)
      ctx.addIssue({
        code: 'custom',
        message: 'Délka akce přesahuje hledané okno',
        path: ['durationMinutes'],
      });
  });
export type AvailabilitySearch = z.infer<typeof AvailabilitySearchSchema>;

export const FreeSlotSchema = z.object({ startsAt: isoDateTime, endsAt: isoDateTime });
export type FreeSlot = z.infer<typeof FreeSlotSchema>;

export const AvailabilityResultSchema = z.object({
  room: RoomSchema,
  freeSlots: z.array(FreeSlotSchema).min(1),
  score: z.number(),
  reasons: z.array(z.string()),
  coverage: ScheduleCoverageSchema,
  occupancy: z.array(OccupancyItemSchema),
});
export type AvailabilityResult = z.infer<typeof AvailabilityResultSchema>;
export const AvailabilityResponseSchema = z.object({
  items: z.array(AvailabilityResultSchema),
  summary: z.object({
    matchingRooms: z.number().int().nonnegative(),
    verifiedRooms: z.number().int().nonnegative(),
    unverifiedRooms: z.number().int().nonnegative(),
    availableRooms: z.number().int().nonnegative(),
  }),
});
export type AvailabilityResponse = z.infer<typeof AvailabilityResponseSchema>;
/** Handoff only; the future write endpoint must recheck current rights and availability. */
export const RoomSelectionSchema = z
  .object({
    roomId: z.string().min(1),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    expectedAttendees: z.number().int().min(1),
  })
  .refine(validTimeRange, { message: 'Začátek musí být před koncem', path: ['endsAt'] });
export type RoomSelection = z.infer<typeof RoomSelectionSchema>;

/** Kontrola konfliktů pro konkrétní místnost a čas. */
export const ConflictCheckSchema = z
  .object({
    roomId: z.string().min(1),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    expectedAttendees: z.number().int().min(1).optional(),
    ignoreReservationId: z.string().min(1).optional(),
  })
  .refine(validTimeRange, { message: 'Začátek musí být před koncem', path: ['endsAt'] });
export type ConflictCheck = z.infer<typeof ConflictCheckSchema>;

export const ConflictSchema = z.object({
  kind: z.enum(['SCHEDULE', 'RESERVATION', 'BLOCK', 'CAPACITY', 'INACTIVE_ROOM', 'UNVERIFIED_SCHEDULE']),
  message: z.string(),
  startsAt: isoDateTime.optional(),
  endsAt: isoDateTime.optional(),
  refId: z.string().optional(),
});
export type Conflict = z.infer<typeof ConflictSchema>;

export const ConflictCheckResultSchema = z.object({
  ok: z.boolean(),
  conflicts: z.array(ConflictSchema),
});
export type ConflictCheckResult = z.infer<typeof ConflictCheckResultSchema>;
