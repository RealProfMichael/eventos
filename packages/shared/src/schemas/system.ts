import { z } from 'zod';
import { ActorTypes } from '../enums';
import { isoDateTime } from './common';

export const NotificationSchema = z.object({
  id: z.string(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  link: z.string().nullable(),
  readAt: isoDateTime.nullable(),
  createdAt: isoDateTime,
});
export type Notification = z.infer<typeof NotificationSchema>;
export const NotificationsReadAllResponseSchema = z.object({ updatedCount: z.number().int().nonnegative() });

export const AuditLogSchema = z.object({
  id: z.string(),
  actorId: z.string().nullable(),
  actorName: z.string().nullable().optional(),
  actorType: z.enum(ActorTypes),
  entityType: z.string(),
  entityId: z.string(),
  action: z.string(),
  changes: z.unknown(),
  createdAt: isoDateTime,
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

export const AuditQuerySchema = z
  .object({
    entityType: z.string().optional(),
    entityId: z.string().optional(),
    eventId: z.string().trim().min(1).optional().describe('Akce včetně jejích rezervací a přihlášek'),
    action: z.string().trim().min(1).optional(),
    actorType: z.enum(ActorTypes).optional(),
    from: isoDateTime.optional().describe('Začátek období včetně'),
    to: isoDateTime.optional().describe('Konec období bez tohoto okamžiku'),
  })
  .refine(({ from, to }) => !from || !to || Date.parse(from) < Date.parse(to), {
    message: 'Začátek období musí být před jeho koncem.',
    path: ['to'],
  });
export type AuditQuery = z.infer<typeof AuditQuerySchema>;

/**
 * Doménové události posílané přes interní event bus (apps/api).
 * Názvy používej přes tuto konstantu, ne jako holé stringy.
 */
export const DomainEvents = {
  ReservationCreated: 'reservation.created',
  ReservationApproved: 'reservation.approved',
  ReservationRejected: 'reservation.rejected',
  ReservationChanged: 'reservation.changed',
  ReservationCancelled: 'reservation.cancelled',
  EventUpdated: 'event.updated',
  EventCancelled: 'event.cancelled',
  RoomBlocked: 'room.blocked',
  RegistrationCreated: 'registration.created',
  RegistrationCancelled: 'registration.cancelled',
  StagSyncFinished: 'stag.sync.finished',
} as const;
export type DomainEventName = (typeof DomainEvents)[keyof typeof DomainEvents];
