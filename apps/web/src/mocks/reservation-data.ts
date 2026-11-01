import type { Event, Reservation } from '@eventos/shared';

/** Inputs for reservation UI work only; POST /events remains unimplemented until B-12. */
export const mockReservationEvents: Event[] = [];
export const mockReservations: Reservation[] = [];
export const mockReservationParticipants: { eventId: string; status: string }[] = [];

export function resetMockReservations() {
  mockReservations.length = 0;
  mockReservationParticipants.length = 0;
  mockReservationEvents.splice(
    0,
    mockReservationEvents.length,
    ...['organizer', 'manager', 'member'].map((organizerId) => ({
      id: `reservation-demo-${organizerId}`,
      title: 'Ukázkový koncept pro rezervaci',
      description: null,
      organizerId,
      status: 'DRAFT' as const,
      visibility: 'INTERNAL' as const,
      expectedAttendees: 10,
      capacityLimit: null,
      registrationOpen: false,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: '2026-11-01T00:00:00.000Z',
    })),
  );
}
resetMockReservations();
