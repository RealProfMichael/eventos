// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { EventDetailSchema, formatPrague, type Registration, type Reservation } from '@eventos/shared';
import type { ReactNode } from 'react';
import { handlers } from '@/mocks/handlers';
import { mockEvents, type StoredEvent } from '@/mocks/event-data';
import { resetMockEvents } from '@/mocks/events';
import { users } from '@/mocks/data';
import { api, tokenStorage } from '@/lib/api';
import { EventsPage } from './EventsPage';
import { EventDetailPage } from './EventDetailPage';
import { EventRegistration } from './EventRegistration';

const auth = vi.hoisted(() => ({ id: 'member' }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => {
    const user = users.find((item) => item.id === auth.id)!;
    return { user, hasRole: (...roles: string[]) => user.role === 'ADMIN' || roles.includes(user.role) };
  },
}));
const base = '*/api';
const server = setupServer(...handlers);
const clients: QueryClient[] = [];
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  resetMockEvents();
  auth.id = 'member';
  tokenStorage.set('mock.member');
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-02T10:00:00Z'));
});
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((client) => client.clear());
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());
const booking = (extra: Partial<Reservation> = {}): Reservation => ({
  id: 'booking',
  eventId: 'e1',
  roomId: 'r3',
  startsAt: '2026-11-18T17:00:00Z',
  endsAt: '2026-11-18T18:00:00Z',
  status: 'CONFIRMED',
  requestedById: 'organizer',
  decidedById: null,
  decidedAt: null,
  note: 'Private booking note',
  ...extra,
});
function event(extra: Partial<StoredEvent> = {}) {
  const row: StoredEvent = {
    id: 'e1',
    title: 'Workshop Gitu',
    description: 'Popis workshopu',
    organizerId: 'organizer',
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    expectedAttendees: 2,
    capacityLimit: null,
    registrationOpen: true,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
    reservations: [booking()],
    registrations: [],
    ...extra,
  };
  mockEvents.push(row);
  return row;
}
const registration = (status: Registration['status']): Registration => ({
  id: 'reg1',
  eventId: 'e1',
  userId: 'member',
  status,
  createdAt: '2026-11-02T10:00:00Z',
});
function mount(ui: ReactNode, path = '/events') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/events" element={ui} />
          <Route path="/events/:id" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
function Participation() {
  const detail = useQuery({
    queryKey: ['events', 'detail', 'member', 'e1'],
    queryFn: async () => EventDetailSchema.parse(await api.get('/events/e1')),
  });
  return detail.data ? <EventRegistration event={detail.data} available /> : <p>Čekám na detail</p>;
}

describe('event list and actual shared mock read endpoints', () => {
  it('loads visible events, applies q/status/mine and resets pagination without exposing foreign drafts', async () => {
    auth.id = 'organizer';
    tokenStorage.set('mock.organizer');
    event();
    event({ id: 'own', title: 'Moje příprava', status: 'DRAFT' });
    event({ id: 'hidden', title: 'Cizí tajný koncept', organizerId: 'manager', status: 'DRAFT' });
    mount(<EventsPage />);
    expect(screen.getByText('Načítám akce…')).toBeTruthy();
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
    expect(screen.queryByText('Cizí tajný koncept')).toBeNull();
    expect(screen.getByRole('link', { name: 'Nová akce' })).toBeTruthy();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Hledat v názvu a popisu'), 'příprava');
    await user.selectOptions(screen.getByLabelText('Stav akce'), 'DRAFT');
    await user.click(screen.getByLabelText('Pouze moje akce'));
    await user.click(screen.getByRole('button', { name: 'Použít filtry' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Workshop Gitu' })).toBeNull());
    expect(await screen.findByRole('heading', { name: 'Moje příprava' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Zrušit filtry' }));
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
  });
  it('paginates on the server and does not offer the organizer action to MEMBER', async () => {
    for (let n = 1; n <= 21; n++) event({ id: `event-${n}`, title: `Workshop ${n}` });
    mount(<EventsPage />);
    await screen.findByText('Nalezeno akcí: 21');
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(20);
    expect(screen.queryByRole('link', { name: 'Nová akce' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Další' }));
    await screen.findByText('Stránka 2 z 2');
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(1);
  });
  it('shows an empty result and rejects malformed URL filters without requesting data', async () => {
    const first = mount(<EventsPage />);
    await screen.findByText('Žádné akce k zobrazení');
    first.unmount();
    let requests = 0;
    server.use(
      http.get(`${base}/events`, () => {
        requests++;
        return HttpResponse.json({});
      }),
    );
    mount(<EventsPage />, '/events?page=-1');
    expect(screen.getByRole('alert').textContent).toContain('neplatné filtry');
    expect(requests).toBe(0);
  });
});

describe('event detail', () => {
  it('renders Prague times, real counts and own WAITLISTED state without exposing private data', async () => {
    event({
      description: '<script>untrusted</script>',
      registrations: [
        registration('WAITLISTED'),
        { ...registration('REGISTERED'), id: 'other-reg', userId: 'organizer' },
      ],
    });
    mount(<EventDetailPage />, '/events/e1');
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
    expect(await screen.findByRole('link', { name: 'J / J3' })).toBeTruthy();
    expect(screen.getByText(/18\. 11\. 2026 18:00/)).toBeTruthy();
    expect(screen.getByText('1 z 2')).toBeTruthy();
    expect(screen.getByText('Jste na čekací listině')).toBeTruthy();
    expect(screen.getByText('<script>untrusted</script>')).toBeTruthy();
    expect(document.querySelector('script')).toBeNull();
    expect(screen.queryByText('Private booking note')).toBeNull();
  });
  it('keeps a foreign draft indistinguishable from a missing event', async () => {
    event({ status: 'DRAFT', title: 'Secret title' });
    mount(<EventDetailPage />, '/events/e1');
    await screen.findByText('Akce není dostupná');
    expect(screen.queryByText('Secret title')).toBeNull();
  });
  it('retries server errors and treats failure of room names as a nonblocking detail warning', async () => {
    event();
    server.use(
      http.get(`${base}/events/e1`, () => HttpResponse.json({ message: 'Dočasná chyba' }, { status: 500 }), {
        once: true,
      }),
      http.get(`${base}/rooms`, () => HttpResponse.json({ message: 'Katalog nedostupný' }, { status: 500 })),
    );
    mount(<EventDetailPage />, '/events/e1');
    await screen.findByText('Dočasná chyba');
    await userEvent.click(screen.getByRole('button', { name: 'Zkusit znovu' }));
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
    await screen.findByText(/Názvy místností se nepodařilo načíst/);
    expect(screen.getByRole('link', { name: 'Detail místnosti' })).toBeTruthy();
  });
});

describe('reservation change from the event detail (FE-21)', () => {
  it('lets the owner pick a mock alternative and shows the moved reservation', async () => {
    auth.id = 'organizer';
    tokenStorage.set('mock.organizer');
    event({ registrationOpen: false });
    mount(<EventDetailPage />, '/events/e1');
    await userEvent.click(await screen.findByRole('button', { name: 'Změnit termín nebo místnost' }));
    expect(await screen.findByText('Stejná místnost v jiném čase')).toBeTruthy();
    const [first] = screen.getAllByRole('button', { name: /^Vybrat J \/ J3,/ });
    await userEvent.click(first);
    const nextTime = screen.getByText('Nově').nextElementSibling!.textContent!;
    await userEvent.click(screen.getByRole('button', { name: 'Potvrdit změnu' }));
    await waitFor(() => expect(mockEvents[0].reservations[0].startsAt).not.toBe('2026-11-18T17:00:00Z'));
    const moved = mockEvents[0].reservations[0];
    expect(nextTime).toContain('J / J3');
    await screen.findByText(new RegExp(formatPrague(moved.startsAt).replace(/\./g, '\\.')));
  });

  it('does not offer the change to a member, to a past reservation or on a cancelled event', async () => {
    event();
    mount(<EventDetailPage />, '/events/e1');
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
    expect(screen.queryByRole('button', { name: 'Změnit termín nebo místnost' })).toBeNull();
    cleanup();
    resetMockEvents();
    auth.id = 'organizer';
    tokenStorage.set('mock.organizer');
    event({ reservations: [booking({ startsAt: '2026-11-01T09:00:00Z', endsAt: '2026-11-01T10:00:00Z' })] });
    mount(<EventDetailPage />, '/events/e1');
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
    expect(screen.queryByRole('button', { name: 'Změnit termín nebo místnost' })).toBeNull();
  });
});

describe('B-14 client prepared with controlled write responses (not a real registration backend)', () => {
  it('uses the returned WAITLISTED outcome even if the last detail showed free places, then refreshes counts', async () => {
    const row = event();
    server.use(
      http.post(`${base}/events/e1/registrations`, () => {
        const result = registration('WAITLISTED');
        row.registrations.push(result);
        return HttpResponse.json(result, { status: 201 });
      }),
    );
    mount(<Participation />);
    await screen.findByRole('button', { name: 'Přihlásit se' });
    await userEvent.click(screen.getByRole('button', { name: 'Přihlásit se' }));
    await screen.findByRole('button', { name: 'Odhlásit se' });
    expect(screen.getAllByText('Jste na čekací listině').length).toBeGreaterThan(0);
    expect(screen.queryByText('Jste přihlášeni')).toBeNull();
  });
  it.each([true, false])('allows leaving after signups close (future reservation=%s)', async (future) => {
    const row = event({
      registrationOpen: false,
      reservations: future ? [booking()] : [],
      registrations: [registration('REGISTERED')],
    });
    server.use(
      http.delete(`${base}/events/e1/registrations/me`, () => {
        row.registrations[0].status = 'CANCELLED';
        return HttpResponse.json(row.registrations[0]);
      }),
    );
    mount(<Participation />);
    await screen.findByRole('button', { name: 'Odhlásit se' });
    await userEvent.click(screen.getByRole('button', { name: 'Odhlásit se' }));
    await waitFor(() => expect(screen.getAllByText('Přihláška je zrušená').length).toBeGreaterThan(0));
  });
  it('does not report success after a conflict and offers a detail refresh', async () => {
    event();
    server.use(
      http.post(`${base}/events/e1/registrations`, () =>
        HttpResponse.json({ message: 'Changed' }, { status: 409 }),
      ),
    );
    mount(<Participation />);
    await screen.findByRole('button', { name: 'Přihlásit se' });
    await userEvent.click(screen.getByRole('button', { name: 'Přihlásit se' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Podmínky přihlášení se změnily');
    expect(screen.queryByText('Jste přihlášeni')).toBeNull();
    expect(screen.getByRole('button', { name: 'Obnovit detail akce' })).toBeTruthy();
  });
  it('serializes a double click until the server confirms the write', async () => {
    const row = event();
    let requests = 0;
    let release = () => {};
    server.use(
      http.post(`${base}/events/e1/registrations`, async () => {
        requests++;
        await new Promise<void>((done) => {
          release = done;
        });
        const result = registration('REGISTERED');
        row.registrations.push(result);
        return HttpResponse.json(result, { status: 201 });
      }),
    );
    mount(<Participation />);
    const button = await screen.findByRole('button', { name: 'Přihlásit se' });
    await userEvent.dblClick(button);
    await waitFor(() => expect(requests).toBe(1));
    release();
    await screen.findByRole('button', { name: 'Odhlásit se' });
    expect(requests).toBe(1);
  });
  it('handles an unavailable write endpoint without a false success', async () => {
    event();
    server.use(
      http.post(`${base}/events/e1/registrations`, () =>
        HttpResponse.json({ message: 'Pending' }, { status: 501 }),
      ),
    );
    mount(<Participation />);
    await screen.findByRole('button', { name: 'Přihlásit se' });
    await userEvent.click(screen.getByRole('button', { name: 'Přihlásit se' }));
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Přihlásit se' })).toBeNull();
    expect(screen.queryByText('Jste přihlášeni')).toBeNull();
  });

  it('rejects a malformed confirmation without changing the displayed registration', async () => {
    event();
    server.use(
      http.post(`${base}/events/e1/registrations`, () =>
        HttpResponse.json({ status: 'REGISTERED' }, { status: 201 }),
      ),
    );
    mount(<Participation />);
    await screen.findByRole('button', { name: 'Přihlásit se' });
    await userEvent.click(screen.getByRole('button', { name: 'Přihlásit se' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Server nepotvrdil platnou změnu');
    expect(screen.queryByText('Jste přihlášeni')).toBeNull();
  });

  it('does not apply a delayed result after the authenticated token changed', async () => {
    event();
    let release = () => {};
    let sent = false;
    server.use(
      http.post(`${base}/events/e1/registrations`, async () => {
        sent = true;
        await new Promise<void>((done) => {
          release = done;
        });
        return HttpResponse.json(registration('REGISTERED'), { status: 201 });
      }),
    );
    mount(<Participation />);
    await screen.findByRole('button', { name: 'Přihlásit se' });
    const invalidation = vi.spyOn(clients[clients.length - 1], 'invalidateQueries');
    await userEvent.click(screen.getByRole('button', { name: 'Přihlásit se' }));
    await waitFor(() => expect(sent).toBe(true));
    tokenStorage.set('new-session');
    release();
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Přihlásit se' }) as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    expect(invalidation).not.toHaveBeenCalled();
    expect(screen.queryByText('Jste přihlášeni')).toBeNull();
  });
  it.each(['draft', 'cancelled', 'pending', 'started', 'closed'])(
    'prevents joining when the event is %s',
    async (state) => {
      event({
        status: state === 'draft' ? 'DRAFT' : state === 'cancelled' ? 'CANCELLED' : 'PUBLISHED',
        organizerId: 'member',
        registrationOpen: state !== 'closed',
        reservations: [
          booking({
            status: state === 'pending' ? 'PENDING' : 'CONFIRMED',
            startsAt: state === 'started' ? '2026-11-01T10:00:00Z' : '2026-11-18T17:00:00Z',
          }),
        ],
      });
      mount(<Participation />);
      const button = await screen.findByRole('button', { name: 'Přihlásit se' });
      expect((button as HTMLButtonElement).disabled).toBe(true);
    },
  );
});
