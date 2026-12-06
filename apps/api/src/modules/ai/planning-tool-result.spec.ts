import { describe, expect, it } from 'vitest';
import { planningToolResult } from './mcp-http-tools';

const event = {
  id: 'evt-1',
  title: 'Workshop',
  description: 'Interní popis, který model nepotřebuje',
  organizerId: 'user-1',
  status: 'PUBLISHED',
  visibility: 'INTERNAL',
  expectedAttendees: 20,
  capacityLimit: 30,
  registrationOpen: true,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-02T10:00:00.000Z',
};

const reservation = {
  id: 'res-1',
  eventId: 'evt-1',
  roomId: 'room-1',
  startsAt: '2026-11-18T12:00:00.000Z',
  endsAt: '2026-11-18T13:00:00.000Z',
  status: 'CONFIRMED',
  requestedById: 'user-2',
  decidedById: 'user-1',
  decidedAt: '2026-11-02T10:00:00.000Z',
  note: 'Soukromá poznámka účastníka',
};

describe('planning tool result', () => {
  it('drops event descriptions and reservation notes before the model sees them', () => {
    const listed = planningToolResult('list_events', {
      items: [event],
      total: 1,
      page: 1,
      pageSize: 50,
    });
    const detail = planningToolResult('get_event', {
      ...event,
      reservations: [reservation],
      registeredCount: 1,
      waitlistedCount: 0,
      myRegistration: {
        id: 'reg-1',
        eventId: 'evt-1',
        userId: 'user-1',
        status: 'REGISTERED',
        createdAt: '2026-11-02T10:00:00.000Z',
      },
    });
    const mine = planningToolResult('list_my_reservations', {
      organized: [reservation],
      requested: [{ ...reservation, id: 'res-2', eventId: 'evt-foreign', note: 'Žádost na cizí akci' }],
    });
    const encoded = JSON.stringify({ listed, detail, mine });
    expect(encoded).not.toContain('Soukromá poznámka');
    expect(encoded).not.toContain('Žádost na cizí akci');
    expect(encoded).not.toContain('Interní popis');
    expect(encoded).not.toContain('myRegistration');
    expect(detail).toMatchObject({
      id: 'evt-1',
      title: 'Workshop',
      registeredCount: 1,
      reservations: [{ id: 'res-1', roomId: 'room-1', status: 'CONFIRMED' }],
    });
    expect(mine).toEqual({
      organized: [
        {
          id: 'res-1',
          eventId: 'evt-1',
          roomId: 'room-1',
          startsAt: reservation.startsAt,
          endsAt: reservation.endsAt,
          status: 'CONFIRMED',
        },
      ],
      requested: [
        {
          id: 'res-2',
          eventId: 'evt-foreign',
          roomId: 'room-1',
          startsAt: reservation.startsAt,
          endsAt: reservation.endsAt,
          status: 'CONFIRMED',
        },
      ],
    });
  });
});
