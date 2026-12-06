// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';

const login = vi.hoisted(() => vi.fn());
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: null, login }) }));

afterEach(() => {
  cleanup();
  login.mockReset();
});

const show = () =>
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );

describe('LoginPage (WP-FE-30)', () => {
  it('labels the fields and lets the browser offer saved credentials', () => {
    show();
    const email = screen.getByLabelText('E-mail') as HTMLInputElement;
    const password = screen.getByLabelText('Heslo') as HTMLInputElement;
    expect(email.type).toBe('email');
    expect(email.autocomplete).toBe('username');
    expect(password.type).toBe('password');
    expect(password.autocomplete).toBe('current-password');
  });

  it('announces a failed login to screen readers and marks the fields invalid', async () => {
    login.mockRejectedValue(new Error('Neplatný e-mail nebo heslo.'));
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Přihlásit se' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Neplatný e-mail nebo heslo.');
    expect(screen.getByLabelText('Heslo').getAttribute('aria-invalid')).toBe('true');
  });
});
