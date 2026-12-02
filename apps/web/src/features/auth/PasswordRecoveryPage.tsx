import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { PasswordResetRequestSchema, PasswordResetSchema } from '@eventos/shared';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';

export function PasswordRecoveryPage({ reset = false }: { reset?: boolean }) {
  const { logout } = useAuth();
  const [token] = useState(() => window.location.hash.slice(1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const validLink = !reset || /^[a-f0-9]{64}$/.test(token);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !validLink) return;
    const fields = new FormData(event.currentTarget);
    const parsed = reset
      ? PasswordResetSchema.safeParse({ token, newPassword: fields.get('password') })
      : PasswordResetRequestSchema.safeParse({ email: String(fields.get('email') ?? '').trim() });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    if (reset && fields.get('password') !== fields.get('repeat')) {
      setError('Zadaná hesla se neshodují.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.post(reset ? '/auth/password/reset' : '/auth/password/forgot', parsed.data);
      if (reset) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
        logout();
      }
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Požadavek se nepodařilo vyřídit.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-brand-50 p-4">
      <Card className="w-full max-w-sm space-y-4 p-7">
        <h1 className="text-xl font-semibold">{reset ? 'Nastavit nové heslo' : 'Obnovit heslo'}</h1>
        {sent ? (
          <p role="status">
            {reset
              ? 'Heslo bylo změněno. Přihlaste se novým heslem.'
              : 'Pokud účet existuje, e-mailem obdržíte odkaz pro nastavení nového hesla.'}
          </p>
        ) : !validLink ? (
          <p role="alert">
            Odkaz není platný.{' '}
            <Link className="underline" to="/forgot-password">
              Vyžádat nový odkaz
            </Link>
          </p>
        ) : (
          <form onSubmit={submit} autoComplete="off" className="space-y-4" noValidate>
            {reset ? (
              <>
                <label className="block text-sm font-medium">
                  Nové heslo
                  <Input type="password" name="password" required />
                </label>
                <label className="block text-sm font-medium">
                  Zopakovat heslo
                  <Input type="password" name="repeat" required />
                </label>
              </>
            ) : (
              <label className="block text-sm font-medium">
                E-mail
                <Input type="email" name="email" required />
              </label>
            )}
            {error && (
              <p role="alert" className="text-sm text-rose-800">
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {reset ? 'Uložit nové heslo' : 'Poslat odkaz'}
            </Button>
          </form>
        )}
        <Link className="block text-sm text-brand-700 underline" to="/login">
          Zpět k přihlášení
        </Link>
      </Card>
    </div>
  );
}
