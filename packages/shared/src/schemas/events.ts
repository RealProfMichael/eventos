import { z } from 'zod';
import { EventStatuses, EventVisibilities, ReservationStatuses, RegistrationStatuses } from '../enums';
import {
  isoDateTime,
  queryBoolean,
  TimeRangeSchema,
  validTimeRange,
  validQueryRange,
  PaginationQuerySchema,
} from './common';

// ---------- Events ----------
export const EventSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  organizerId: z.string(),
  organizerName: z.string().optional(),
  hasImage: z.boolean().optional(),
  status: z.enum(EventStatuses),
  visibility: z.enum(EventVisibilities),
  audienceGroupId: z.string().nullable().optional(),
  expectedAttendees: z.number().int(),
  capacityLimit: z.number().int().nullable(),
  registrationOpen: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Event = z.infer<typeof EventSchema>;
export const EVENT_IMAGE_MAX_BYTES = 1024 * 1024;
export const EventImageTypeSchema = z.enum(['image/jpeg', 'image/png', 'image/webp']);
export const DEFAULT_IMAGE_POSITION = { x: 50, y: 50 };
export const EventImagePositionSchema = z.object({
  x: z.number().int().min(0).max(100),
  y: z.number().int().min(0).max(100),
});
export type EventImagePosition = z.infer<typeof EventImagePositionSchema>;
export const EventImageSchema = z.object({
  contentType: EventImageTypeSchema,
  base64: z.string().max(1_398_104),
  position: EventImagePositionSchema.default(DEFAULT_IMAGE_POSITION),
});
export type EventImage = z.infer<typeof EventImageSchema>;
export type EventImageType = z.infer<typeof EventImageTypeSchema>;

export const CreateEventSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'Název akce musí mít alespoň 3 znaky.')
    .max(200, 'Název akce může mít nejvýše 200 znaků.'),
  description: z.string().max(5000, 'Popis může mít nejvýše 5 000 znaků.').optional(),
  visibility: z.enum(EventVisibilities).default('PUBLIC'),
  audienceGroupId: z.string().min(1).nullable().optional(),
  expectedAttendees: z
    .number({ invalid_type_error: 'Zadejte počet.' })
    .int('Zadejte celé číslo.')
    .min(1, 'Zadejte alespoň 1.')
    .max(2_147_483_647, 'Zadané číslo je příliš vysoké.'),
  capacityLimit: z
    .number({ invalid_type_error: 'Zadejte počet.' })
    .int('Zadejte celé číslo.')
    .min(1, 'Zadejte alespoň 1.')
    .max(2_147_483_647, 'Zadané číslo je příliš vysoké.')
    .optional(),
  registrationOpen: z.boolean().default(false),
});
export type CreateEvent = z.infer<typeof CreateEventSchema>;

export const UpdateEventSchema = CreateEventSchema.partial().refine((r) => Object.keys(r).length > 0, {
  message: 'Změna nesmí být prázdná',
});
export type UpdateEvent = z.infer<typeof UpdateEventSchema>;
export const EventQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(EventStatuses).optional(),
  mine: queryBoolean.optional(),
  q: z.string().optional(),
});
export type EventQuery = z.infer<typeof EventQuerySchema>;
export const ReservationQuerySchema = z.object({
  status: z.enum(ReservationStatuses).optional(),
  mine: queryBoolean.optional(),
  eventId: z.string().optional(),
});
export const RoomBlockSchema = z.object({
  id: z.string(),
  roomId: z.string(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  reason: z.string(),
  createdById: z.string(),
  createdAt: isoDateTime,
});
export type RoomBlock = z.infer<typeof RoomBlockSchema>;

// ---------- Reservations ----------
export const ReservationSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  roomId: z.string(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  status: z.enum(ReservationStatuses),
  requestedById: z.string(),
  decidedById: z.string().nullable(),
  decidedAt: isoDateTime.nullable(),
  note: z.string().nullable(),
});
export type Reservation = z.infer<typeof ReservationSchema>;
const ReservationSlotSchema = ReservationSchema.pick({ roomId: true, startsAt: true, endsAt: true });
type ReservationSlot = z.infer<typeof ReservationSlotSchema>;

export function sameReservationSlot(expected: ReservationSlot, actual: ReservationSlot) {
  return (
    expected.roomId === actual.roomId &&
    Date.parse(expected.startsAt) === Date.parse(actual.startsAt) &&
    Date.parse(expected.endsAt) === Date.parse(actual.endsAt)
  );
}

export const CreateReservationSchema = z
  .object({
    eventId: z.string(),
    roomId: z.string(),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    note: z.string().max(1000).optional(),
  })
  .refine(validTimeRange, { message: 'Začátek musí být před koncem', path: ['endsAt'] });
export type CreateReservation = z.infer<typeof CreateReservationSchema>;

export const ChangeReservationSchema = z
  .object({
    roomId: z.string().optional(),
    startsAt: isoDateTime.optional(),
    endsAt: isoDateTime.optional(),
    note: z.string().max(1000).optional(),
    expectedSlot: ReservationSlotSchema.optional(),
  })
  .refine((r) => [r.roomId, r.startsAt, r.endsAt, r.note].some((value) => value !== undefined), {
    message: 'Změna nesmí být prázdná',
  })
  .refine((r) => !r.startsAt || !r.endsAt || validTimeRange({ startsAt: r.startsAt, endsAt: r.endsAt }), {
    message: 'Začátek musí být před koncem',
    path: ['endsAt'],
  });
export type ChangeReservation = z.infer<typeof ChangeReservationSchema>;

/** Validate the merged interval, including when PATCH contains only one boundary. */
export function validateReservationChange(
  current: { startsAt: string; endsAt: string },
  change: ChangeReservation,
) {
  return TimeRangeSchema.parse({ ...current, ...change });
}

export const DecideReservationSchema = z.object({
  reason: z.string().max(1000).trim().optional(),
  expectedSlot: ReservationSlotSchema.optional(),
});
export type DecideReservation = z.infer<typeof DecideReservationSchema>;
export const ReservationApprovalItemSchema = ReservationSchema.pick({
  id: true,
  roomId: true,
  startsAt: true,
  endsAt: true,
  status: true,
}).extend({
  status: z.literal('PENDING'),
  requiredCapacity: z.number().int().positive(),
  canApprove: z.boolean().optional(),
});

export const CreateRoomBlockSchema = z
  .object({
    roomId: z.string(),
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    reason: z.string().min(3).max(500),
  })
  .refine(validTimeRange, { message: 'Začátek musí být před koncem', path: ['endsAt'] });
export type CreateRoomBlock = z.infer<typeof CreateRoomBlockSchema>;

// ---------- Registrations ----------
export const RegistrationSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  userId: z.string(),
  status: z.enum(RegistrationStatuses),
  createdAt: isoDateTime,
});
export type Registration = z.infer<typeof RegistrationSchema>;

// ---------- Calendar ----------
export const CalendarQuerySchema = z
  .object({
    from: isoDateTime,
    to: isoDateTime,
    buildingId: z.string().optional(),
    roomId: z.string().optional(),
    mine: queryBoolean.optional(),
  })
  .refine(validQueryRange, { message: 'Začátek musí být před koncem', path: ['to'] });
export type CalendarQuery = z.infer<typeof CalendarQuerySchema>;

export const CalendarItemSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  title: z.string(),
  roomCode: z.string(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  status: z.enum(ReservationStatuses),
  eventStatus: z.enum(EventStatuses).optional(),
});
export type CalendarItem = z.infer<typeof CalendarItemSchema>;
