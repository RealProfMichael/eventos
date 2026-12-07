// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { EventSchema } from '@eventos/shared';
import { handlers } from '@/mocks/handlers';
import { rooms, users } from '@/mocks/data';
import { mockEvents } from '@/mocks/event-data';
import { resetMockEvents } from '@/mocks/events';

const reservations = () => mockEvents.flatMap((event) => event.reservations);
import { api, tokenStorage } from '@/lib/api';
import { CreateEventPage } from './CreateEventPage';

const auth = vi.hoisted(() => ({ role: 'ORGANIZER' }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: users.find((user) => user.role === auth.role),
    hasRole: (...roles: string[]) => auth.role === 'ADMIN' || roles.includes(auth.role),
  }),
}));
const server = setupServer(...handlers);
const selection = {
  roomId: 'r3',
  startsAt: '2026-11-18T17:00:00.000Z',
  endsAt: '2026-11-18T18:00:00.000Z',
  expectedAttendees: 10,
};
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-01T10:00:00Z'));
  auth.role = 'ORGANIZER';
  tokenStorage.set('mock.organizer');
  resetMockEvents();
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.restoreAllMocks();
  vi.useRealTimers();
  rooms[2].requiresApproval = false;
});
afterAll(() => server.close());

function mount(draftId?: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter
        initialEntries={[
          { pathname: '/events/new', search: draftId ? `?draft=${draftId}` : '', state: { selection } },
        ]}
      >
        <CreateEventPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
async function summary(capacityLimit?: number) {
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Změnit termín nebo místnost' }));
  await user.type(screen.getByLabelText('Název akce'), 'Workshop Gitu');
  if (capacityLimit !== undefined)
    await user.type(screen.getByLabelText('Limit přihlášek (volitelný)'), String(capacityLimit));
  await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
  await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
  await screen.findByRole('radio', { name: /J3/ });
  await waitFor(() =>
    expect((screen.getByRole('button', { name: 'Pokračovat' }) as HTMLButtonElement).disabled).toBe(false),
  );
  await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
  await screen.findByText('Kontrola konfliktů prošla.');
  return user;
}

describe('create event wizard through real HTTP mocks', () => {
  it('books a room for an existing draft without creating a duplicate event', async () => {
    const draft = EventSchema.parse(
      await api.post('/events', {
        title: 'Koncept od asistenta',
        expectedAttendees: 10,
      }),
    );
    mount(draft.id);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Změnit termín nebo místnost' }));
    const name = (await screen.findByLabelText('Název akce')) as HTMLInputElement;
    expect(name.value).toBe(draft.title);
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByRole('radio', { name: /J3/ });
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Pokračovat' }) as HTMLButtonElement).disabled).toBe(false),
    );
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByText('Kontrola konfliktů prošla.');
    await user.click(screen.getByRole('button', { name: 'Dokončit rezervaci konceptu' }));
    await screen.findByRole('heading', { name: 'Akce a rezervace jsou uložené' });
    expect(mockEvents).toHaveLength(1);
    expect(reservations()[0].eventId).toBe(draft.id);
  });
  it('uses the exact handoff and goes directly to the summary without running another search', async () => {
    const search = vi.fn(() => HttpResponse.json({}, { status: 500 }));
    server.use(http.post('*/api/availability/search', search));
    mount();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Název akce'), 'Workshop Gitu');
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByRole('heading', { name: 'Souhrn' });
    await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
    await screen.findByRole('heading', { name: 'Akce a rezervace jsou uložené' });
    expect(search).not.toHaveBeenCalled();
    expect(reservations()[0]).toMatchObject({
      roomId: selection.roomId,
      startsAt: selection.startsAt,
      endsAt: selection.endsAt,
    });
  });
  it('shows a search error and allows retry without losing the form', async () => {
    server.use(
      http.post(
        '*/api/availability/search',
        () => HttpResponse.json({ statusCode: 503, message: 'Katalog není dostupný.' }, { status: 503 }),
        { once: true },
      ),
    );
    mount();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Změnit termín nebo místnost' }));
    await user.type(screen.getByLabelText('Název akce'), 'Workshop Gitu');
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByText('Hledání selhalo: Katalog není dostupný.');
    await user.click(screen.getByRole('button', { name: 'Zkusit hledání znovu' }));
    await screen.findByRole('radio', { name: /J3/ });
  });
  it('does not offer a room when schedule coverage is missing', async () => {
    mount();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Změnit termín nebo místnost' }));
    await user.type(screen.getByLabelText('Název akce'), 'Workshop Gitu');
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    fireEvent.change(screen.getByLabelText('Datum'), { target: { value: '2027-11-18' } });
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByText('Pro tento termín chybí ověřený rozvrh. Zvolte jiný čas nebo budovu.');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(mockEvents).toHaveLength(0);
  });
  it.each([false, true])(
    'creates one draft and reports the actual reservation state (approval=%s)',
    async (approval) => {
      rooms[2].requiresApproval = approval;
      mount();
      const user = await summary();
      expect(mockEvents).toHaveLength(0);
      await user.dblClick(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
      await screen.findByRole('heading', { name: 'Akce a rezervace jsou uložené' });
      expect(mockEvents).toHaveLength(1);
      expect(mockEvents[0]).toMatchObject({
        status: 'DRAFT',
        registrationOpen: false,
        organizerId: 'organizer',
      });
      expect(reservations()).toHaveLength(1);
      expect(reservations()[0]).toMatchObject({
        roomId: selection.roomId,
        startsAt: selection.startsAt,
        endsAt: selection.endsAt,
        eventId: mockEvents[0].id,
        status: approval ? 'PENDING' : 'CONFIRMED',
      });
      const event = mockEvents[0];
      const list = await api.get<{ items: { id: string }[] }>('/events?mine=true');
      expect(list.items.map((item) => item.id)).toEqual([event.id]);
      const detail = await api.get<{ reservations: unknown[] }>(`/events/${event.id}`);
      expect(detail.reservations).toEqual(event.reservations);
      expect(await api.get(`/reservations?eventId=${event.id}`)).toEqual(event.reservations);
      // New reservations must be visible to subsequent availability checks, even in mock mode.
      const check = await fetch('http://localhost/api/availability/check', {
        method: 'POST',
        headers: { Authorization: 'Bearer mock.organizer', 'Content-Type': 'application/json' },
        body: JSON.stringify(selection),
      });
      expect(await check.json()).toMatchObject({
        ok: false,
        conflicts: [expect.objectContaining({ kind: 'RESERVATION', refId: event.reservations[0].id })],
      });
      await api.post(`/events/${event.id}/cancel`, {});
      expect(event.reservations).toHaveLength(1);
      expect(event.reservations[0].status).toBe('CANCELLED');
      expect(await api.post('/availability/check', selection)).toMatchObject({ ok: true, conflicts: [] });
    },
  );
  it('validates details and time, keeps values when going back and searches for the larger capacity limit', async () => {
    mount();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Změnit termín nebo místnost' }));
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    await user.type(screen.getByLabelText('Název akce'), 'Workshop Gitu');
    await user.type(screen.getByLabelText('Limit přihlášek (volitelný)'), '50');
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    fireEvent.change(screen.getByLabelText('Do'), { target: { value: '17:00' } });
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    expect(await screen.findByText('Konec musí být po začátku ve stejném dni.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Do'), { target: { value: '19:00' } });
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByRole('radio', { name: /J3/ });
    expect(screen.queryByRole('radio', { name: /J8/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Zpět' }));
    await user.click(screen.getByRole('button', { name: 'Zpět' }));
    expect((screen.getByLabelText('Název akce') as HTMLInputElement).value).toBe('Workshop Gitu');
  });
  it('rechecks before writing and refuses a newly occupied room', async () => {
    mount();
    const user = await summary();
    server.use(
      http.post('*/api/availability/check', () =>
        HttpResponse.json({
          ok: false,
          conflicts: [{ kind: 'RESERVATION', message: 'Místnost mezitím někdo obsadil.' }],
        }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
    await screen.findByText('Místnost mezitím někdo obsadil.');
    expect(mockEvents).toHaveLength(0);
    expect(reservations()).toHaveLength(0);
  });
  it('retains and reuses the draft when reservation creation fails', async () => {
    mount();
    const user = await summary();
    server.use(
      http.post(
        '*/api/reservations',
        () => HttpResponse.json({ statusCode: 409, message: 'Termín mezitím obsazen.' }, { status: 409 }),
        { once: true },
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
    await screen.findByText('Termín mezitím obsazen.');
    expect(mockEvents).toHaveLength(1);
    const id = mockEvents[0].id;
    await user.click(screen.getByRole('button', { name: 'Dokončit rezervaci konceptu' }));
    await screen.findByRole('heading', { name: 'Akce a rezervace jsou uložené' });
    expect(mockEvents).toHaveLength(1);
    expect(reservations()[0].eventId).toBe(id);
  });
  it('restores a cleared saved limit before allowing the draft reservation to continue', async () => {
    mount();
    const user = await summary(40);
    server.use(
      http.post(
        '*/api/reservations',
        () => HttpResponse.json({ message: 'Termín mezitím obsazen.' }, { status: 409 }),
        { once: true },
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
    await screen.findByText('Termín mezitím obsazen.');
    const id = mockEvents[0].id;
    for (let step = 0; step < 3; step++) await user.click(screen.getByRole('button', { name: 'Zpět' }));
    await user.clear(screen.getByLabelText('Limit přihlášek (volitelný)'));
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByText(
      'Uložený limit nelze vymazat. Obnovili jsme jeho hodnotu; můžete zadat jiný limit.',
    );
    expect((screen.getByLabelText('Limit přihlášek (volitelný)') as HTMLInputElement).value).toBe('40');
    expect(mockEvents[0].capacityLimit).toBe(40);
    expect(reservations()).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByRole('radio', { name: /J3/ });
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Pokračovat' }) as HTMLButtonElement).disabled).toBe(false),
    );
    await user.click(screen.getByRole('button', { name: 'Pokračovat' }));
    await screen.findByText('Kontrola konfliktů prošla.');
    expect(screen.getByText('10 / 40')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Dokončit rezervaci konceptu' }));
    await screen.findByRole('heading', { name: 'Akce a rezervace jsou uložené' });
    expect(mockEvents).toHaveLength(1);
    expect(mockEvents[0].capacityLimit).toBe(40);
    expect(reservations()).toHaveLength(1);
    expect(reservations()[0].eventId).toBe(id);
  });
  it.each(['network', 'invalid-json', 'invalid-schema', 'empty-body', 'server-error'])(
    'blocks blind retries when event creation has an uncertain outcome (%s)',
    async (failure) => {
      let attempts = 0;
      const fetch = globalThis.fetch;
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if (String(input).endsWith('/api/events') && init?.method === 'POST') {
          attempts++;
          // Commit through the shared HTTP handler, then lose only its response body.
          if (failure === 'network') throw new TypeError('Failed to fetch');
          await fetch(input, init);
          if (failure === 'empty-body') return new Response(null, { status: 204 });
          return new Response(failure === 'invalid-schema' ? '{}' : 'invalid JSON', {
            status: failure === 'server-error' ? 503 : 201,
          });
        }
        return fetch(input, init);
      });
      mount();
      const user = await summary();
      await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
      await screen.findByText(/Není jisté, zda se koncept uložil/);
      expect(
        (screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }) as HTMLButtonElement).closest(
          'fieldset',
        )?.disabled,
      ).toBe(true);
      await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
      expect(attempts).toBe(1);
      expect(mockEvents).toHaveLength(failure === 'network' ? 0 : 1);
      expect(reservations()).toHaveLength(0);
    },
  );
  it('reconciles a committed reservation after its response is lost without duplicating either write', async () => {
    mount();
    const user = await summary();
    const post = api.post;
    let lost = false;
    vi.spyOn(api, 'post').mockImplementation(async (path, body) => {
      const result = await post(path, body);
      if (path === '/reservations' && !lost) {
        lost = true;
        throw new Error('Spojení přerušeno po zápisu.');
      }
      return result as never;
    });
    await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
    await screen.findByText('Spojení přerušeno po zápisu.');
    expect(reservations()).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Dokončit rezervaci konceptu' }));
    await screen.findByRole('heading', { name: 'Akce a rezervace jsou uložené' });
    expect(mockEvents).toHaveLength(1);
    expect(reservations()).toHaveLength(1);
  });
  it('stops subsequent writes when the session changes after the draft was saved', async () => {
    mount();
    const user = await summary();
    const post = api.post;
    vi.spyOn(api, 'post').mockImplementation(async (path, body) => {
      const result = await post(path, body);
      if (path === '/events') tokenStorage.set('mock.member');
      return result as never;
    });
    await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
    await screen.findByText('Přihlášení se změnilo.');
    expect(mockEvents).toHaveLength(1);
    expect(reservations()).toHaveLength(0);
  });
  it('shows a server permission error without creating a draft', async () => {
    mount();
    const user = await summary();
    server.use(
      http.post('*/api/events', () =>
        HttpResponse.json(
          { statusCode: 403, message: 'Organizátorská role byla odebrána.' },
          { status: 403 },
        ),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'Vytvořit akci a rezervaci' }));
    await screen.findByText('Organizátorská role byla odebrána.');
    expect(mockEvents).toHaveLength(0);
    expect(reservations()).toHaveLength(0);
  });
  it('does not render a write form for a member', () => {
    auth.role = 'MEMBER';
    mount();
    expect(screen.getByRole('alert').textContent).toContain('nemáte oprávnění');
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
