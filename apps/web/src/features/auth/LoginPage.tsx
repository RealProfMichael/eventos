import { CalendarCheck2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { safeReturnPath } from '@/app/return-path';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth';
import { RegisterRequestSchema } from '@eventos/shared';

const localLogin = import.meta.env.VITE_LOCAL_LOGIN === 'true';

function requestedReturnPath(state: unknown) {
  if (!state || typeof state !== 'object' || !('from' in state)) return undefined;
  return (state as { from?: unknown }).from;
}

function sessionNotice(state: unknown) {
  if (!state || typeof state !== 'object' || !('reason' in state)) return undefined;
  if (state.reason === 'expired') return 'Vaše přihlášení vypršelo. Přihlaste se znovu.';
  if (state.reason === 'password-changed') return 'Heslo bylo změněno. Přihlaste se znovu novým heslem.';
}

export function LoginPage() {
  const { user, login, register } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const returnTo = safeReturnPath(requestedReturnPath(location.state));
  const notice = sessionNotice(location.state);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={returnTo} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (creating) {
        const input = RegisterRequestSchema.safeParse({ email: email.trim(), name, password });
        if (!input.success) {
          setError(
            'Zkontrolujte jméno, e-mail a heslo. Heslo musí mít alespoň 8 znaků a vejít se do 72 bajtů.',
          );
          return;
        }
        await register(input.data);
      } else await login(email.trim(), password);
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
        {notice && (
          <p
            className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
            role="status"
          >
            {notice}
          </p>
        )}
        <form onSubmit={onSubmit} autoComplete="off" className="space-y-4">
          {creating && (
            <label className="block text-sm font-medium">
              Jméno
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
          )}
          <div>
            <label htmlFor="login-email" className="mb-1 block text-sm font-medium">
              {localLogin && !creating ? 'E-mail nebo přihlašovací jméno' : 'E-mail'}
            </label>
            <Input
              id="login-email"
              type={localLogin && !creating ? 'text' : 'email'}
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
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
              minLength={creating ? 8 : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Zpracovávám…' : creating ? 'Vytvořit účet' : 'Přihlásit se'}
          </Button>
        </form>
        {!creating && (
          <Link
            className="mt-4 block text-center text-sm font-medium text-brand-700 underline"
            to="/forgot-password"
          >
            Zapomenuté heslo
          </Link>
        )}
        <Button
          variant="ghost"
          type="button"
          disabled={busy}
          className="mt-3 w-full"
          onClick={() => {
            setCreating(!creating);
            setPassword('');
            setError(null);
          }}
        >
          {creating ? 'Zpět k přihlášení' : 'Založit účet účastníka'}
        </Button>
      </Card>
    </div>
  );
}
