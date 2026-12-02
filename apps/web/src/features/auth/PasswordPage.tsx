import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { ChangePasswordSchema } from '@eventos/shared';
import { Card, Input, PageHeader } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { api, tokenStorage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export function PasswordPage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    const input = ChangePasswordSchema.safeParse(Object.fromEntries(values));
    if (!input.success) {
      setError('Zadejte jiné heslo o délce alespoň 8 znaků.');
      return;
    }
    setError('');
    setBusy(true);
    const token = tokenStorage.get();
    try {
      await api.post('/auth/password', input.data);
      if (tokenStorage.get() === token) {
        logout();
        navigate('/login', { replace: true, state: { reason: 'password-changed', from: '/' } });
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Heslo se nepodařilo změnit.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Změnit heslo" />
      <Card>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <label className="block text-sm">
            Současné heslo
            <Input name="currentPassword" type="password" required />
          </label>
          <label className="block text-sm">
            Nové heslo
            <Input name="newPassword" type="password" minLength={8} required />
          </label>
          <Button type="submit" disabled={busy}>
            Uložit heslo
          </Button>
          {error && (
            <p role="alert" className="text-sm text-rose-800">
              {error}
            </p>
          )}
        </form>
      </Card>
    </div>
  );
}
