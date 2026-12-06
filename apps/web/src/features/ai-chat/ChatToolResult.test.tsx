// @vitest-environment jsdom
import { MemoryRouter } from 'react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { rooms } from '@/mocks/data';
import { ChatToolResultView } from './ChatToolResult';

afterEach(cleanup);
function show(name: string, result: unknown) {
  render(
    <MemoryRouter>
      <ChatToolResultView tool={{ name, result }} />
    </MemoryRouter>,
  );
  fireEvent.click(document.querySelector('summary')!);
}
const availability = (source: 'LIVE' | 'FIXTURE' | null) => ({
  items: [
    {
      room: { ...rooms[0], id: 'room/with space' },
      freeSlots: [{ startsAt: '2026-11-18T12:00:00.000Z', endsAt: '2026-11-18T15:00:00.000Z' }],
      score: 1,
      reasons: [],
      occupancy: [],
      coverage: {
        verified: true,
        source,
        syncedAt: '2026-10-30T12:00:00.000Z',
        coveredFrom: '2026-11-18T00:00:00.000Z',
        coveredTo: '2026-11-19T00:00:00.000Z',
      },
    },
  ],
  summary: { matchingRooms: 3, verifiedRooms: 1, unverifiedRooms: 2, availableRooms: 1 },
});

describe('chat tool results', () => {
  it('renders fixture coverage and room links without exposing reservation controls', () => {
    show('find_available_rooms', availability('FIXTURE'));
    expect(screen.getByText(/Neověřených místností: 2/)).toBeTruthy();
    expect(screen.getByText(/Zdroj FIXTURE/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'J · J1' }).getAttribute('href')).toBe(
      '/rooms/room%2Fwith%20space',
    );
    expect(screen.queryByRole('button', { name: /rezervovat|potvrdit/i })).toBeNull();
    expect(screen.getByText(/Europe\/Prague/)).toBeTruthy();
  });

  it('does not invent a data source or display free slots without a known source', () => {
    show('find_available_rooms', availability(null));
    expect(screen.getByText('Dostupnost nelze potvrdit')).toBeTruthy();
    expect(screen.queryByText(/Europe\/Prague/)).toBeNull();
    expect(screen.queryByText(/Zdroj FIXTURE/)).toBeNull();
  });

  it('distinguishes an empty verified search from unverified candidates', () => {
    show('find_available_rooms', {
      items: [],
      summary: { matchingRooms: 19, verifiedRooms: 2, unverifiedRooms: 17, availableRooms: 0 },
    });
    expect(screen.getByText('Žádná ověřená volná místnost nebyla nalezena.')).toBeTruthy();
    expect(screen.getByText(/Neověřených místností: 17/)).toBeTruthy();
    expect(screen.queryByText(/FIXTURE|LIVE/)).toBeNull();
  });

  it('renders an event list as links and does not offer to create one', () => {
    show('list_events', {
      items: [
        {
          id: 'evt 1',
          title: 'Workshop',
          description: null,
          organizerId: 'user-1',
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
          expectedAttendees: 20,
          capacityLimit: null,
          registrationOpen: true,
          createdAt: '2026-11-01T10:00:00.000Z',
          updatedAt: '2026-11-02T10:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 50,
    });
    expect(screen.getByRole('link', { name: 'Workshop' }).getAttribute('href')).toBe('/events/evt%201');
    expect(screen.getByText('zveřejněná')).toBeTruthy();
    expect(screen.getByText('Zobrazeno 1 z 1. Seznam nezakládá akci.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('counts only the ten event rows the card actually renders', () => {
    show('list_events', {
      items: Array.from({ length: 12 }, (_, index) => ({
        id: `evt-${index}`,
        title: `Akce ${index}`,
        status: 'PUBLISHED',
      })),
      total: 50,
      page: 1,
      pageSize: 50,
    });
    expect(screen.getByText('Zobrazeno 10 z 50. Seznam nezakládá akci.')).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(10);
    expect(screen.queryByRole('link', { name: 'Akce 10' })).toBeNull();
  });

  it('labels reservations of my events separately from reservations I requested', () => {
    show('list_my_reservations', {
      organized: [
        {
          id: 'res-1',
          eventId: 'evt-1',
          startsAt: '2026-11-18T12:00:00.000Z',
          endsAt: '2026-11-18T13:00:00.000Z',
          status: 'CONFIRMED',
          note: 'Soukromá poznámka',
        },
      ],
      requested: [
        {
          id: 'res-2',
          eventId: 'evt-foreign',
          startsAt: '2026-11-19T12:00:00.000Z',
          endsAt: '2026-11-19T13:00:00.000Z',
          status: 'PENDING',
          note: 'Žádost na cizí akci',
        },
      ],
    });
    expect(screen.getByText('Rezervace mých akcí: zobrazeno 1 z 1.')).toBeTruthy();
    expect(screen.getByText('Rezervace, které jsem žádal: zobrazeno 1 z 1.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /18\. 11\. 2026/ }).getAttribute('href')).toBe('/events/evt-1');
    expect(document.body.textContent).not.toContain('Soukromá poznámka');
    expect(document.body.textContent).not.toContain('Žádost na cizí akci');
  });

  it('rejects invalid tool data without printing arbitrary JSON or secrets', () => {
    show('get_room_detail', { secret: 'private-key', name: '<script>alert(1)</script>' });
    expect(screen.getByText(/Výsledek nástroje nelze zobrazit/)).toBeTruthy();
    expect(document.body.textContent).not.toContain('private-key');
    expect(document.querySelector('script')).toBeNull();
  });
});
