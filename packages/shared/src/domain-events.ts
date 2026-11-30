import type { ActorType } from './enums';
import type { DomainEventName } from './schemas/system';

export interface ActorContext {
  userId: string | null;
  name?: string;
  type: ActorType;
  correlationId: string;
}
interface ReservationChange {
  actor: ActorContext;
  reservationId: string;
  eventId: string;
  roomId: string;
  startsAt: string;
  endsAt: string;
  changes: Record<string, { before: unknown; after: unknown }>;
}
interface EventChange {
  actor: ActorContext;
  eventId: string;
  changes: Record<string, { before: unknown; after: unknown }>;
}
interface RegistrationChange {
  actor: ActorContext;
  eventId: string;
  registrationId: string;
  userId: string;
}
export interface DomainEventPayloads {
  'reservation.created': ReservationChange;
  'reservation.approved': ReservationChange;
  'reservation.rejected': ReservationChange;
  'reservation.changed': ReservationChange;
  'reservation.cancelled': ReservationChange;
  'event.updated': EventChange;
  'event.cancelled': EventChange;
  'room.blocked': { actor: ActorContext; blockId: string; roomId: string; affectedReservationIds: string[] };
  'registration.created': RegistrationChange;
  'registration.cancelled': RegistrationChange;
  'stag.sync.finished': { syncRunId: string; roomIds: string[]; affectedReservationIds: string[] };
}
/** Emit after commit. Audit itself is saved in the same transaction as the business write. */
export type DomainEvent<T extends DomainEventName = DomainEventName> = T extends DomainEventName
  ? { id: string; name: T; occurredAt: string; payload: DomainEventPayloads[T] }
  : never;
