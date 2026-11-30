// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardPage } from './DashboardPage';

const get = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  api: { get },
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { name: 'Jan Novák', role: 'ORGANIZER' } }) }));

afterEach(() => {
  cleanup();
  get.mockReset();
});

function show() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const event = { id: 'e1', title: 'Hackathon', status: 'PUBLISHED' };
const reservation = {
  id: 'r1',
  eventId: 'e1',
  status: 'PENDING',
  startsAt: '2026-12-01T09:00:00.000Z',
  endsAt: '2026-12-01T11:00:00.000Z',
};

describe('DashboardPage', () => {
  it('zobrazí akce, rezervace, přihlášky a nepřečtené notifikace', async () => {
    get.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/events/e2'
          ? { id: 'e2', title: 'Cizí přednáška' }
          : {
              events: [event],
              reservations: [reservation],
              registrations: [
                { id: 'g1', eventId: 'e2', status: 'WAITLISTED', createdAt: '2026-11-20T10:00:00.000Z' },
              ],
              unreadNotifications: 3,
            },
      ),
    );
    show();
    expect(await screen.findByText('Nepřečtené notifikace: 3')).toBeTruthy();
    expect(screen.getAllByText('Hackathon')).toHaveLength(2);
    expect(screen.getByText('Čeká na schválení')).toBeTruthy();
    expect(await screen.findByText('Cizí přednáška')).toBeTruthy();
    expect(screen.getByText('Na čekací listině')).toBeTruthy();
    // Vlastní akce už v přehledu je, detail se načítá jen pro chybějící ID.
    expect(get).not.toHaveBeenCalledWith('/events/e1');
    expect(get).not.toHaveBeenCalledWith('/events', expect.anything());
  });

  it('dotáhne název akce, která by v prvních 200 záznamech seznamu nebyla', async () => {
    get.mockImplementation((path: string) =>
      path === '/events/e999'
        ? Promise.resolve({ id: 'e999', title: 'Akce z konce katalogu' })
        : path === '/me/dashboard'
          ? Promise.resolve({
              events: [],
              reservations: [],
              registrations: [
                { id: 'g9', eventId: 'e999', status: 'REGISTERED', createdAt: '2026-11-20T10:00:00.000Z' },
              ],
              unreadNotifications: 0,
            })
          : Promise.reject(new Error(`unexpected ${path}`)),
    );
    show();
    expect(await screen.findByText('Akce z konce katalogu')).toBeTruthy();
  });

  it('při selhání detailu ponechá obecný popisek', async () => {
    get.mockImplementation((path: string) =>
      path === '/me/dashboard'
        ? Promise.resolve({
            events: [],
            reservations: [],
            registrations: [
              { id: 'g1', eventId: 'gone', status: 'REGISTERED', createdAt: '2026-11-20T10:00:00.000Z' },
            ],
            unreadNotifications: 0,
          })
        : Promise.reject(new Error('404')),
    );
    show();
    expect(await screen.findByText('Akce')).toBeTruthy();
    expect(screen.getByText('Přihlášen')).toBeTruthy();
  });

  it('prázdný přehled ukáže prázdný stav', async () => {
    get.mockResolvedValue({ events: [], reservations: [], registrations: [], unreadNotifications: 0 });
    show();
    expect(await screen.findByText('Zatím tu nic není')).toBeTruthy();
  });

  it('při chybě nabídne opakování', async () => {
    get.mockRejectedValue(new Error('boom'));
    show();
    expect(await screen.findByRole('button', { name: /znovu|zkusit/i })).toBeTruthy();
  });
});
