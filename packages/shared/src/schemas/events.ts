import { z } from 'zod';
import { EventStatuses, EventVisibilities, ReservationStatuses, RegistrationStatuses } from '../enums';
import { isoDateTime } from './common';

// ---------- Events ----------
export const EventSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  organizerId: z.string(),
  status: z.enum(EventStatuses),
  visibility: z.enum(EventVisibilities),
  expectedAttendees: z.number().int(),
  capacityLimit: z.number().int().nullable(),
  registrationOpen: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});
export type Event = z.infer<typeof EventSchema>;

export const CreateEventSchema = z.object({
  title: z.string().min(3).max(200),
  description: z.string().max(5000).optional(),
  visibility: z.enum(EventVisibilities).default('PUBLIC'),
  expectedAttendees: z.number().int().min(1),
  capacityLimit: z.number().int().min(1).optional(),
  registrationOpen: z.boolean().default(false),
});
export type CreateEvent = z.infer<typeof CreateEventSchema>;

export const UpdateEventSchema = CreateEventSchema.partial();
export type UpdateEvent = z.infer<typeof UpdateEventSchema>;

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

export const CreateReservationSchema = z.object({
  eventId: z.string(),
  roomId: z.string(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  note: z.string().max(1000).optional(),
});
export type CreateReservation = z.infer<typeof CreateReservationSchema>;

export const ChangeReservationSchema = z.object({
  roomId: z.string().optional(),
  startsAt: isoDateTime.optional(),
  endsAt: isoDateTime.optional(),
  note: z.string().max(1000).optional(),
});
export type ChangeReservation = z.infer<typeof ChangeReservationSchema>;

export const DecideReservationSchema = z.object({ reason: z.string().max(1000).optional() });

export const CreateRoomBlockSchema = z.object({
  roomId: z.string(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  reason: z.string().min(3).max(500),
});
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
export const CalendarQuerySchema = z.object({
  from: isoDateTime,
  to: isoDateTime,
  buildingId: z.string().optional(),
  roomId: z.string().optional(),
  mine: z.coerce.boolean().optional(),
});
export type CalendarQuery = z.infer<typeof CalendarQuerySchema>;

export const CalendarItemSchema = z.object({
  id: z.string(),
  eventId: z.string(),
  title: z.string(),
  roomCode: z.string(),
  startsAt: isoDateTime,
  endsAt: isoDateTime,
  status: z.enum(ReservationStatuses),
});
export type CalendarItem = z.infer<typeof CalendarItemSchema>;
