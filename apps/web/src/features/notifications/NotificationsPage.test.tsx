// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { MemoryRouter } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { tokenStorage } from '@/lib/api';
import { AuthProvider, useAuth } from '@/lib/auth';
import { notificationsApi } from '@/lib/notifications';
import { authHandlers } from '@/mocks/auth';
import { mockNotifications, saveMockNotifications } from '@/mocks/notification-data';
import { notificationHandlers } from '@/mocks/notifications';
import { NotificationBell } from './NotificationBell';
import { NotificationsPage } from './NotificationsPage';

const server = setupServer(...authHandlers, ...notificationHandlers);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => tokenStorage.set('mock.member'));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  mockNotifications.splice(0);
  tokenStorage.clear();
});
afterAll(() => server.close());

function TestInbox() {
  const { user, login } = useAuth();
  return (
    <>
      <button type="button" onClick={() => void login('organizator@eventos.local', 'eventos123')}>
        Přihlásit organizátora
      </button>
      {user && (
        <>
          <NotificationBell userId={user.id} />
          <NotificationsPage />
        </>
      )}
    </>
  );
}

function renderInbox() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/notifications']}>
          <TestInbox />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const bell = (count: number) => ({
  name: count ? `Notifikace, nepřečtené zprávy: ${count}` : 'Notifikace',
});

describe('notification inbox', () => {
  it('updates the shared count after marking one message and then all messages as read', async () => {
    saveMockNotifications(
      ['member'],
      'first',
      'event.updated',
      'Změna termínu',
      'Platí nový termín.',
      'event-1',
    );
    saveMockNotifications(
      ['member'],
      'second',
      'event.cancelled',
      'Zrušení akce',
      'Akce je zrušena.',
      'event-2',
    );
    renderInbox();

    await screen.findByRole('link', bell(2));
    const first = screen.getByRole('heading', { name: 'Změna termínu' }).closest('li')!;
    expect(within(first).getByRole('link', { name: 'Otevřít akci' }).getAttribute('href')).toBe(
      '/events/event-1',
    );
    fireEvent.click(within(first).getByRole('button', { name: 'Označit jako přečtené' }));
    await screen.findByRole('link', bell(1));
    within(first).getByText('Přečteno', { exact: true });

    fireEvent.click(screen.getByRole('button', { name: 'Označit vše jako přečtené' }));
    await screen.findByRole('link', bell(0));
    expect(screen.getAllByText('Přečteno', { exact: true })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: 'Označit vše jako přečtené' })).toBeNull();
  });

  it('keeps the count during a pending mutation and after a permission error', async () => {
    saveMockNotifications(['member'], 'notice', 'event.updated', 'Změna akce', 'Obsah.', 'event-1');
    let respond!: () => void;
    const pending = new Promise<void>((resolve) => {
      respond = resolve;
    });
    server.use(
      http.post('*/api/notifications/:id/read', async () => {
        await pending;
        return HttpResponse.json({ message: 'Nemáte oprávnění' }, { status: 403 });
      }),
    );
    renderInbox();
    await screen.findByRole('link', bell(1));
    const button = screen.getByRole('button', { name: 'Označit jako přečtené' });
    fireEvent.click(button);
    try {
      await waitFor(() => expect(button.hasAttribute('disabled')).toBe(true));
      screen.getByRole('link', bell(1));
    } finally {
      respond();
    }

    expect((await screen.findByRole('alert')).textContent).toContain('nepodařilo označit');
    screen.getByRole('link', bell(1));
    screen.getByText('Nepřečteno');
    server.resetHandlers();
    fireEvent.click(button);
    await screen.findByRole('link', bell(0));
  });

  it('keeps inboxes separate when the signed-in user changes', async () => {
    saveMockNotifications(['member'], 'member-only', 'event.updated', 'Zpráva člena', 'Soukromá.', 'event-1');
    saveMockNotifications(
      ['organizer'],
      'org-only',
      'event.updated',
      'Zpráva organizátora',
      'Jiná.',
      'event-2',
    );
    renderInbox();
    await screen.findByRole('heading', { name: 'Zpráva člena' });
    expect(screen.queryByRole('heading', { name: 'Zpráva organizátora' })).toBeNull();

    let respond!: () => void;
    const pending = new Promise<void>((resolve) => {
      respond = resolve;
    });
    server.use(
      http.post('*/api/notifications/:id/read', async () => {
        await pending;
        return HttpResponse.json({ message: 'Token vypršel' }, { status: 401 });
      }),
    );
    const previousRequest = notificationsApi
      .markRead(mockNotifications[0].id)
      .catch((error: unknown) => error);
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Přihlásit organizátora' }));
      await screen.findByRole('heading', { name: 'Zpráva organizátora' });
    } finally {
      respond();
    }

    expect(await previousRequest).toMatchObject({ status: 401 });
    screen.getByRole('heading', { name: 'Zpráva organizátora' });
    expect(screen.queryByRole('heading', { name: 'Zpráva člena' })).toBeNull();
    screen.getByRole('link', bell(1));
  });

  it('lets the user retry a failed inbox request and shows an empty inbox after recovery', async () => {
    server.use(
      http.get('*/api/notifications', () => HttpResponse.json({ message: 'Chyba serveru' }, { status: 500 })),
    );
    renderInbox();
    expect((await screen.findByRole('alert')).textContent).toContain('Chyba serveru');
    server.resetHandlers();
    fireEvent.click(screen.getByRole('button', { name: 'Zkusit znovu' }));
    await screen.findByText('Žádné zprávy');
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
