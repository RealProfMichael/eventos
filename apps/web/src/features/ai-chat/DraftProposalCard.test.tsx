// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { AiActionSchema } from '@eventos/shared';
import { DraftProposalCard } from './DraftProposalCard';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { handlers } from '@/mocks/handlers';
import { resetMockEvents } from '@/mocks/events';
import { rooms } from '@/mocks/data';
import { api, tokenStorage } from '@/lib/api';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  resetMockEvents();
  tokenStorage.set('mock.organizer');
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  tokenStorage.clear();
});
function show(operation: unknown) {
  const proposal = AiActionSchema.parse({
    id: 'proposal',
    status: 'PROPOSED',
    operation,
    expiresAt: '2027-01-03T12:00:00Z',
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <DraftProposalCard proposal={proposal} account="organizer" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return proposal;
}
describe('shared confirmation capability in the chat card', () => {
  it('keeps the existing concept confirmation controls', () => {
    show({ kind: 'CREATE_EVENT', input: { title: 'Koncept', expectedAttendees: 20 } });
    expect(screen.getByRole('button', { name: 'Potvrdit koncept' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Zrušit návrh' })).toBeDefined();
  });
  it('explains a proposal-only operation without exposing confirmation controls', () => {
    show({ kind: 'REGISTER_FOR_EVENT', eventId: 'event' });
    expect(screen.getByRole('status').textContent).toContain('zatím nelze potvrdit');
    expect(screen.queryAllByRole('button')).toEqual([]);
  });
  it('keeps verified chat planning cards immediately confirmable without fetching a raw preview', () => {
    show({
      kind: 'PLAN_RESERVATION',
      target: { type: 'existing', eventId: 'event' },
      slot: {
        roomId: 'room',
        startsAt: '2027-01-03T12:00:00Z',
        endsAt: '2027-01-03T13:00:00Z',
        expectedAttendees: 20,
      },
      roomLabel: 'J / J3',
      eventLabel: 'Seminář',
      requiresApproval: false,
    });
    expect(screen.getByText('J / J3 · 20 účastníků')).toBeDefined();
    expect((screen.getByRole('button', { name: 'Potvrdit rezervaci' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
  it('loads names and the exact Prague interval, then sends one confirmation only after a click', async () => {
    const event = await api.post<{ id: string }>('/events', {
      title: 'Seminář potvrzení',
      expectedAttendees: 20,
    });
    let writes = 0;
    const proposal = show({
      kind: 'CREATE_RESERVATION',
      input: {
        eventId: event.id,
        roomId: rooms[0].id,
        startsAt: '2027-01-03T12:00:00Z',
        endsAt: '2027-01-03T13:00:00Z',
        note: 'Technika a projektor',
      },
    });
    server.use(
      http.post('*/api/ai/actions/proposal/confirm', () => {
        writes++;
        return HttpResponse.json({
          ...proposal,
          status: 'EXECUTED',
          result: { eventId: event.id, reservationStatus: 'PENDING' },
        });
      }),
    );
    expect((screen.getByRole('button', { name: 'Potvrdit rezervaci' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await screen.findByText('Návrh rezervace: Seminář potvrzení');
    expect(screen.getByText(/13:00.*14:00/)).toBeDefined();
    expect(screen.getByText('Poznámka: Technika a projektor')).toBeDefined();
    expect(writes).toBe(0);
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit rezervaci' }));
    expect(await screen.findByRole('link', { name: 'Rezervace čeká na schválení' })).toBeDefined();
    expect(writes).toBe(1);
  });
  it.each([
    ['2027-01-03T18:00:00Z', '2027-01-04T18:00:00Z', '3. 1. 2027 19:00 – 4. 1. 2027 19:00'],
    ['2027-01-03T22:30:00Z', '2027-01-03T23:30:00Z', '3. 1. 2027 23:30 – 4. 1. 2027 0:30'],
  ])(
    'shows both Prague dates before confirming the interval %s to %s',
    async (startsAt, endsAt, expected) => {
      const event = await api.post<{ id: string }>('/events', {
        title: 'Rezervace přes půlnoc',
        expectedAttendees: 20,
      });
      show({
        kind: 'CREATE_RESERVATION',
        input: { eventId: event.id, roomId: rooms[0].id, startsAt, endsAt },
      });
      await screen.findByText('Návrh rezervace: Rezervace přes půlnoc');
      expect(screen.getByText(expected)).toBeDefined();
      expect((screen.getByRole('button', { name: 'Potvrdit rezervaci' }) as HTMLButtonElement).disabled).toBe(
        false,
      );
    },
  );
  it('blocks confirmation when the summary is inaccessible, and allows an explicit read retry', async () => {
    const event = await api.post<{ id: string }>('/events', {
      title: 'Nedostupný souhrn',
      expectedAttendees: 20,
    });
    server.use(
      http.get('*/api/events/:id', () => HttpResponse.json({ message: 'Akce nenalezena.' }, { status: 404 })),
    );
    show({
      kind: 'CREATE_RESERVATION',
      input: {
        eventId: event.id,
        roomId: rooms[0].id,
        startsAt: '2027-01-03T12:00:00Z',
        endsAt: '2027-01-03T13:00:00Z',
      },
    });
    await screen.findByRole('alert');
    expect((screen.getByRole('button', { name: 'Potvrdit rezervaci' }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole('button', { name: 'Zrušit návrh' }) as HTMLButtonElement).disabled).toBe(false);
    server.resetHandlers();
    await userEvent.click(screen.getByRole('button', { name: 'Načíst souhrn znovu' }));
    await screen.findByText('Návrh rezervace: Nedostupný souhrn');
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Potvrdit rezervaci' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
  });
  it('keeps the proposal after a server conflict and does not retry the write automatically', async () => {
    const event = await api.post<{ id: string }>('/events', {
      title: 'Mezitím obsazená místnost',
      expectedAttendees: 20,
    });
    let writes = 0;
    server.use(
      http.post('*/api/ai/actions/proposal/confirm', () => {
        writes++;
        return HttpResponse.json({ message: 'Místnost nelze pro daný termín rezervovat.' }, { status: 409 });
      }),
    );
    show({
      kind: 'CREATE_RESERVATION',
      input: {
        eventId: event.id,
        roomId: rooms[0].id,
        startsAt: '2027-01-03T12:00:00Z',
        endsAt: '2027-01-03T13:00:00Z',
      },
    });
    await screen.findByText('Návrh rezervace: Mezitím obsazená místnost');
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit rezervaci' }));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Místnost nelze pro daný termín rezervovat.',
    );
    expect(writes).toBe(1);
    expect(screen.queryByRole('link')).toBeNull();
    expect((screen.getByRole('button', { name: 'Zrušit návrh' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
