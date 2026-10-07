import { CalendarCheck2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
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

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('organizator@eventos.local');
  const [password, setPassword] = useState('eventos123');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      navigate('/');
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
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">E-mail</label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Heslo</label>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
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
