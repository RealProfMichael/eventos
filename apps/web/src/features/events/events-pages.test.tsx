// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { EventDetailSchema, type Registration, type Reservation } from '@eventos/shared';
import type { ReactNode } from 'react';
import { handlers } from '@/mocks/handlers';
import { mockAuditLogs } from '@/mocks/audit-data';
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

describe('event publication controls', () => {
  it('lets an organizer publish a reserved event and open or close registration', async () => {
    auth.id = 'organizer';
    tokenStorage.set('mock.organizer');
    const record = event({ status: 'DRAFT', registrationOpen: false });
    mount(<EventDetailPage />, '/events/e1');
    await userEvent.click(await screen.findByRole('button', { name: 'Zveřejnit a otevřít přihlášky' }));
    await screen.findByRole('button', { name: 'Uzavřít přihlašování' });
    expect(record.registrationOpen).toBe(true);
    await userEvent.click(await screen.findByRole('button', { name: 'Uzavřít přihlašování' }));
    await screen.findByRole('button', { name: 'Otevřít přihlašování' });
    expect(record.status).toBe('PUBLISHED');
    expect(record.registrationOpen).toBe(false);
  });

  it('does not offer publication while the reservation awaits approval', async () => {
    auth.id = 'organizer';
    tokenStorage.set('mock.organizer');
    event({ status: 'DRAFT', registrationOpen: false, reservations: [booking({ status: 'PENDING' })] });
    mount(<EventDetailPage />, '/events/e1');
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
    expect(screen.queryByRole('button', { name: 'Zveřejnit a otevřít přihlášky' })).toBeNull();
  });
});

describe('event history', () => {
  it('shows related changes and filters a complete Prague calendar day across the clock change', async () => {
    auth.id = 'organizer';
    tokenStorage.set('mock.organizer');
    event({ registrations: [registration('REGISTERED')] });
    const change = {
      actorId: 'organizer',
      actorType: 'USER',
      entityType: 'Event',
      entityId: 'e1',
      action: 'updated',
      changes: { title: { before: 'Původní workshop', after: 'Workshop Gitu' } },
      createdAt: '2026-10-24T22:30:00Z',
    } as const;
    mockAuditLogs.push(
      { ...change, id: 'event' },
      {
        ...change,
        id: 'reservation',
        entityType: 'Reservation',
        entityId: 'booking',
        actorType: 'AI',
        changes: { status: { before: 'PENDING', after: 'CONFIRMED' } },
        createdAt: '2026-10-25T22:30:00Z',
      },
      {
        ...change,
        id: 'registration',
        entityType: 'Registration',
        entityId: 'reg1',
        actorType: 'SYSTEM',
        actorId: null,
        action: 'promoted',
        changes: { status: { before: 'WAITLISTED', after: 'REGISTERED' } },
        createdAt: '2026-10-25T23:00:00Z',
      },
    );
    mount(<EventDetailPage />, '/events/e1');
    const history = within(await screen.findByRole('region', { name: 'Historie změn' }));
    await history.findByText('Původní workshop → Workshop Gitu');
    expect(history.getByText('AI asistent · vy')).toBeTruthy();
    expect(history.getAllByRole('listitem')).toHaveLength(3);

    fireEvent.change(history.getByLabelText('Datum od'), { target: { value: '2026-10-25' } });
    fireEvent.change(history.getByLabelText('Datum do'), { target: { value: '2026-10-25' } });
    await userEvent.click(history.getByRole('button', { name: 'Použít filtry' }));
    await waitFor(() => expect(history.getAllByRole('listitem')).toHaveLength(2));
    expect(history.queryByRole('heading', { name: /Přijato z čekací listiny/ })).toBeNull();
    await userEvent.click(history.getByRole('button', { name: 'Zrušit filtry' }));
    await history.findByRole('heading', { name: /Přijato z čekací listiny/ });
  });

  it('does not show the history section to a participant who does not own the event', async () => {
    event({ registrations: [registration('REGISTERED')] });
    mount(<EventDetailPage />, '/events/e1');
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
    expect(screen.queryByRole('region', { name: 'Historie změn' })).toBeNull();
  });
});

it('shows an outage, lets the organizer review an alternative, and keeps participants during the move', async () => {
  const row = event({ registrations: [registration('REGISTERED')] });
  tokenStorage.set('mock.manager');
  await api.post('/room-blocks', {
    roomId: row.reservations[0].roomId,
    startsAt: row.reservations[0].startsAt,
    endsAt: row.reservations[0].endsAt,
    reason: 'Porucha osvětlení',
  });
  auth.id = 'organizer';
  tokenStorage.set('mock.organizer');
  mount(<EventDetailPage />, '/events/e1');
  const user = userEvent.setup();
  await screen.findByText('Vyžaduje změnu');
  await user.click(await screen.findByRole('button', { name: 'Přesunout rezervaci' }));
  const originalRoom = row.reservations[0].roomId;
  const choice = await screen.findByText(/Jiná místnost ve stejném čase/);
  await user.click(within(choice.closest('li')!).getByRole('button', { name: 'Vybrat termín' }));
  await screen.findByText('Přihlášení: 1 · Čekající: 0');
  expect(row.reservations[0].roomId).toBe(originalRoom);
  await user.click(screen.getByRole('button', { name: 'Potvrdit přesun' }));
  await screen.findByText(/Rezervace byla přesunuta/);
  expect(row.reservations[0].roomId).not.toBe(originalRoom);
  expect(row.registrationOpen).toBe(false);
  expect(row.registrations[0].status).toBe('REGISTERED');
});

it('preserves the exact stored time when changing only the room manually', async () => {
  auth.id = 'organizer';
  tokenStorage.set('mock.organizer');
  const startsAt = '2026-11-18T17:00:25.123Z';
  const endsAt = '2026-11-18T18:00:42.456Z';
  const row = event({ reservations: [booking({ startsAt, endsAt })] });
  mount(<EventDetailPage />, '/events/e1');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Přesunout rezervaci' }));
  await user.selectOptions(await screen.findByLabelText('Cílová místnost'), 'r2');
  await user.click(screen.getByRole('button', { name: 'Zkontrolovat zadání' }));
  await user.click(await screen.findByRole('button', { name: 'Potvrdit přesun' }));
  await screen.findByText(/Rezervace byla přesunuta/);
  expect(row.reservations[0]).toMatchObject({ roomId: 'r2', startsAt, endsAt });
});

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
  it('lets the organizer correct the title and description of a published event with a reservation', async () => {
    auth.id = 'organizer';
    tokenStorage.set('mock.organizer');
    const stored = event({ registrations: [registration('REGISTERED')] });
    const reservationBefore = { ...stored.reservations[0] };
    const user = userEvent.setup();
    mount(<EventDetailPage />, '/events/e1');
    const openEditor = () => user.click(screen.getByRole('button', { name: 'Upravit akci' }));
    await screen.findByRole('heading', { name: 'Workshop Gitu' });
    await openEditor();
    const title = screen.getByRole('textbox', { name: 'Název akce' });
    const description = screen.getByRole('textbox', { name: 'Popis akce' });
    expect(title).toHaveProperty('value', 'Workshop Gitu');
    expect(description).toHaveProperty('value', 'Popis workshopu');
    await user.clear(title);
    await user.click(screen.getByRole('button', { name: 'Uložit změny' }));
    await screen.findByText('Název akce musí mít alespoň 3 znaky.');
    await user.type(title, 'Workshop práce s Gitem');
    await user.clear(description);
    await user.type(description, 'Doplněný program workshopu.');
    await user.click(screen.getByRole('button', { name: 'Uložit změny' }));
    await screen.findByRole('heading', { name: 'Workshop práce s Gitem' });
    await screen.findByText('Doplněný program workshopu.');
    expect(stored.reservations).toEqual([reservationBefore]);
    expect(stored.registrations).toEqual([registration('REGISTERED')]);
    expect(stored.registrationOpen).toBe(true);

    await openEditor();
    await user.clear(screen.getByRole('textbox', { name: 'Název akce' }));
    await user.click(screen.getByRole('button', { name: 'Zrušit úpravy' }));
    expect(stored.title).toBe('Workshop práce s Gitem');
    expect(screen.queryByRole('textbox', { name: 'Název akce' })).toBeNull();
  });

  it('lets an administrator clear another organizer’s description without overwriting the title', async () => {
    auth.id = 'admin';
    tokenStorage.set('mock.admin');
    const stored = event();
    const user = userEvent.setup();
    mount(<EventDetailPage />, '/events/e1');
    await user.click(await screen.findByRole('button', { name: 'Upravit akci' }));
    await user.clear(screen.getByRole('textbox', { name: 'Popis akce' }));
    stored.title = 'Mezitím přejmenovaný workshop';
    await user.click(screen.getByRole('button', { name: 'Uložit změny' }));
    await screen.findByRole('heading', { name: 'Mezitím přejmenovaný workshop' });
    await screen.findByText('Pořadatel zatím nepřidal popis.');
    expect(stored.description).toBe('');
  });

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
    expect(screen.getByText('0 z 2')).toBeTruthy();
    expect(screen.getByText('Jste na čekací listině')).toBeTruthy();
    expect(screen.getByText('<script>untrusted</script>')).toBeTruthy();
    expect(document.querySelector('script')).toBeNull();
    expect(screen.queryByText('Private booking note')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Upravit akci' })).toBeNull();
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
      auth.id = 'admin';
      tokenStorage.set('mock.admin');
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
