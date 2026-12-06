// @vitest-environment jsdom
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { handlers } from '@/mocks/handlers';
import { users } from '@/mocks/data';
import { resetMockAuditLogs, seedDemoAuditLogs } from '@/mocks/audit-data';
import { tokenStorage } from '@/lib/api';
import { AuditPage } from './AuditPage';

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
  resetMockAuditLogs();
  seedDemoAuditLogs();
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetMockAuditLogs();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <AuditPage />
    </QueryClientProvider>,
  );
}

describe('AuditPage', () => {
  it('renders timeline rows and distinguishes AI actions', async () => {
    mount();
    await screen.findByText('Změna po potvrzeném AI návrhu');
    expect(screen.getByText('published')).toBeTruthy();
    expect(screen.getAllByText('AI').length).toBeGreaterThan(0);
  });

  it('shows empty state when the action filter matches nothing', async () => {
    const user = userEvent.setup();
    mount();
    await screen.findByText('published');
    await user.type(screen.getByLabelText('Akce'), 'neexistuje-xyz');
    await screen.findByText('Žádné záznamy');
  });
});
