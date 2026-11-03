import type { Event, Registration, Reservation, RoomBlock } from '@eventos/shared';

/** Shared catalog/event mock state; reservation writers must attach their records to the same events. */
export interface StoredEvent extends Event {
  reservations: Reservation[];
  registrations: Registration[];
}
export const mockEvents: StoredEvent[] = [];
export const mockEventRoomBlocks: RoomBlock[] = [];
