// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStorage } from '@/lib/api';
import { AuthProvider } from '@/lib/auth';
import { mockEventRoomBlocks, mockEvents } from '@/mocks/event-data';
import { handlers } from '@/mocks/handlers';
import { ApprovalsPage } from './ApprovalsPage';

const server = setupServer(...handlers);
const startsAt = '2026-12-05T17:00:00Z';
const endsAt = '2026-12-05T18:00:00Z';
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-24T12:00:00Z'));
  mockEvents.push({
    id: 'draft',
    title: 'Soukromý koncept',
    organizerId: 'organizer',
    description: null,
    status: 'DRAFT',
    visibility: 'INTERNAL',
    expectedAttendees: 12,
    capacityLimit: null,
    registrationOpen: false,
    createdAt: startsAt,
    updatedAt: startsAt,
    registrations: [],
    reservations: [
      {
        id: 'pending',
        eventId: 'draft',
        roomId: 'r3',
        status: 'PENDING',
        startsAt,
        endsAt,
        requestedById: 'organizer',
        decidedById: null,
        decidedAt: null,
        note: 'Poznámka organizátora',
      },
    ],
  });
});
afterEach(() => {
  cleanup();
  mockEvents.length = 0;
  mockEventRoomBlocks.length = 0;
  tokenStorage.clear();
  vi.useRealTimers();
});

function open(actor = 'manager') {
  tokenStorage.set(`mock.${actor}`);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter>
          <ApprovalsPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

async function inspect() {
  await screen.findByRole('heading', { name: 'J / J3' });
  expect(screen.getByText('Požadovaná kapacita 12 míst')).toBeTruthy();
  expect(screen.getByText(/18:00.*19:00.*Praha/)).toBeTruthy();
  expect(screen.queryByText('Soukromý koncept')).toBeNull();
  expect(screen.queryByText('Poznámka organizátora')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Posoudit žádost' }));
}

describe('approval queue through shared HTTP mocks', () => {
  it('confirms a request and removes it from the pending queue', async () => {
    open();
    await inspect();
    fireEvent.click(screen.getByRole('button', { name: 'Schválit' }));
    await screen.findByText('Rezervace byla schválena.');
    await screen.findByText('Žádné rezervace nečekají na rozhodnutí');
    expect(mockEvents[0].reservations[0].status).toBe('CONFIRMED');
  });

  it('shows conflict details and keeps the request available for rejection with a reason', async () => {
    mockEventRoomBlocks.push({
      id: 'block',
      roomId: 'r3',
      startsAt,
      endsAt,
      reason: 'Výpadek',
      createdById: 'manager',
      createdAt: startsAt,
    });
    open();
    await inspect();
    const reject = screen.getByRole('button', { name: 'Zamítnout' }) as HTMLButtonElement;
    expect(reject.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Schválit' }));
    await screen.findByText(/Místnost je v tomto termínu blokovaná/, { selector: 'li' });
    expect(mockEvents[0].reservations[0].status).toBe('PENDING');
    fireEvent.change(screen.getByLabelText('Důvod rozhodnutí'), { target: { value: 'Výpadek místnosti' } });
    fireEvent.click(reject);
    await screen.findByText('Rezervace byla zamítnuta.');
    expect(mockEvents[0].reservations[0].status).toBe('REJECTED');
  });

  it('hides the queue for an organizer', async () => {
    open('organizer');
    await waitFor(() => expect(screen.getByText('Nemáte oprávnění')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Posoudit žádost' })).toBeNull();
  });
});
