// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { handlers } from '@/mocks/handlers';
import { users } from '@/mocks/data';
import { resetMockEvents } from '@/mocks/events';
import { tokenStorage } from '@/lib/api';
import { AdminPage } from './AdminPage';

const auth = vi.hoisted(() => ({ role: 'ADMIN' as string }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    user: users.find((user) => user.role === auth.role) ?? users[0],
    hasRole: (...roles: string[]) => auth.role === 'ADMIN' || roles.includes(auth.role),
  }),
}));

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  auth.role = 'ADMIN';
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  });
  tokenStorage.set('mock.admin');
  resetMockEvents();
  users.forEach((user, index) => {
    user.role = (['ADMIN', 'SPACE_MANAGER', 'ORGANIZER', 'MEMBER'] as const)[index];
  });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminPage />
    </QueryClientProvider>,
  );
}

describe('AdminPage', () => {
  it('lists users for admin', async () => {
    mount();
    await screen.findByText('admin@eventos.local');
    expect(screen.getByText('student@eventos.local')).toBeTruthy();
    expect(screen.getByLabelText('Role uživatele student@eventos.local')).toBeTruthy();
  });

  it('lets space manager open blocks but not users', async () => {
    auth.role = 'SPACE_MANAGER';
    tokenStorage.set('mock.manager');
    mount();
    expect(screen.getByRole('tab', { name: 'Blokace' })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Uživatelé' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'STAG synchronizace' })).toBeNull();
  });

  it('starts a STAG sync run for admin', async () => {
    const user = userEvent.setup();
    mount();
    await user.click(screen.getByRole('tab', { name: 'STAG synchronizace' }));
    await user.click(screen.getByRole('button', { name: 'Spustit synchronizaci' }));
    await screen.findByText('MOCK_NO_LIVE_IMPORT', {}, { timeout: 3000 });
  });
});
