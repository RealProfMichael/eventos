import { RoleLabels } from '@eventos/shared';
import { Card, PageHeader } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth';

/**
 * Úvodní přehled.
 * TODO(WP-FE-14): moje nadcházející akce, moje rezervace (stav), moje přihlášky, nepřečtené notifikace
 */
export function DashboardPage() {
  const { user } = useAuth();
  return (
    <div>
      <PageHeader
        title={`Ahoj, ${user?.name.split(' ')[0]} 👋`}
        description={`Přihlášen jako ${RoleLabels[user!.role]}.`}
      />
      <div className="grid gap-4 md:grid-cols-3">
        {['Moje nadcházející akce', 'Moje rezervace', 'Moje přihlášky'].map((title) => (
          <Card key={title}>
            <h2 className="font-medium">{title}</h2>
            <p className="mt-2 text-sm text-slate-500">
              Doplní <code className="rounded bg-amber-50 px-1 text-amber-800">WP-FE-14</code>
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
}
