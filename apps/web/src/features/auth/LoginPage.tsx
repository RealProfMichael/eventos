import { CalendarCheck2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { safeReturnPath } from '@/app/return-path';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth';

/** Demo účty ze seedu (apps/api/prisma/seed.ts) – rychlé přepínání rolí při vývoji a prezentaci. */
const demoAccounts = [
  { email: 'admin@eventos.local', label: 'Admin' },
  { email: 'spravce@eventos.local', label: 'Správce prostor' },
  { email: 'organizator@eventos.local', label: 'Organizátor' },
  { email: 'student@eventos.local', label: 'Student' },
];

function requestedReturnPath(state: unknown) {
  if (!state || typeof state !== 'object' || !('from' in state)) return undefined;
  return (state as { from?: unknown }).from;
}

function sessionExpired(state: unknown) {
  return (
    !!state &&
    typeof state === 'object' &&
    'reason' in state &&
    (state as { reason?: unknown }).reason === 'expired'
  );
}

export function LoginPage() {
  const { user, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = safeReturnPath(requestedReturnPath(location.state));
  const expired = sessionExpired(location.state);
  const [email, setEmail] = useState('organizator@eventos.local');
  const [password, setPassword] = useState('eventos123');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={returnTo} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      navigate(returnTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Přihlášení selhalo');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid h-full place-items-center bg-gradient-to-br from-brand-50 to-white p-4">
      <Card className="w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-2 text-xl font-semibold">
          <CalendarCheck2 className="h-7 w-7 text-brand-600" /> EventOS
        </div>
        {expired && (
          <p
            className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
            role="status"
          >
            Vaše přihlášení vypršelo. Přihlaste se znovu.
          </p>
        )}
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-email" className="mb-1 block text-sm font-medium">
              E-mail
            </label>
            <Input
              id="login-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error ? true : undefined}
              required
            />
          </div>
          <div>
            <label htmlFor="login-password" className="mb-1 block text-sm font-medium">
              Heslo
            </label>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={error ? true : undefined}
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Přihlašuji…' : 'Přihlásit se'}
          </Button>
        </form>
        <div className="mt-6 border-t border-slate-200 pt-4">
          <p className="mb-2 text-xs text-slate-500">Demo účty (heslo eventos123):</p>
          <div className="flex flex-wrap gap-2">
            {demoAccounts.map((a) => (
              <Button
                key={a.email}
                variant="outline"
                size="sm"
                type="button"
                onClick={() => setEmail(a.email)}
              >
                {a.label}
              </Button>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}
