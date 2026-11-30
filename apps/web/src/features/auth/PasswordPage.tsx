import { useState, type FormEvent } from 'react';
import { ChangePasswordSchema } from '@eventos/shared';
import { Card, Input, PageHeader } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

export function PasswordPage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    setSaved(false);
    const input = ChangePasswordSchema.safeParse(Object.fromEntries(values));
    if (!input.success) {
      setError('Zadejte jiné heslo o délce alespoň 8 znaků.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await api.post('/auth/password', input.data);
      form.reset();
      setSaved(true);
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
            <Input name="currentPassword" type="password" autoComplete="current-password" required />
          </label>
          <label className="block text-sm">
            Nové heslo
            <Input name="newPassword" type="password" autoComplete="new-password" minLength={8} required />
          </label>
          <Button type="submit" disabled={busy}>
            Uložit heslo
          </Button>
          {error && (
            <p role="alert" className="text-sm text-rose-800">
              {error}
            </p>
          )}
          {saved && (
            <p role="status" className="text-sm text-emerald-800">
              Heslo bylo změněno.
            </p>
          )}
        </form>
      </Card>
    </div>
  );
}
