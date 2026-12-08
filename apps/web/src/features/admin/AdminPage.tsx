import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BuildingSchema,
  StagSyncAcceptedSchema,
  StagSyncRequestSchema,
  StagSyncRunSchema,
  formatPrague,
  parsePragueInput,
  toPragueInput,
  type StagSyncRequest,
} from '@eventos/shared';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, Input, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { buildingLabel, orderBuildings } from '@/lib/buildings';
import { useAuth } from '@/lib/auth';
import { addCalendarDays } from '../search/search-time';
import { AdminUserRoles } from './AdminUserRoles';
import { AdminRooms } from './AdminRooms';

const labels = { running: 'Probíhá', success: 'Dokončeno', failed: 'Chyba nebo částečný výsledek' };

export function AdminPage() {
  const { user } = useAuth();
  return user?.role === 'ADMIN' ? <StagPanel key={user.id} account={user.id} /> : null;
}

function StagPanel({ account }: { account: string }) {
  const client = useQueryClient();
  const [today] = useState(() => toPragueInput(new Date()).slice(0, 10));
  const [error, setError] = useState('');
  const runsKey = ['stag-runs', account] as const;
  const buildings = useQuery({
    queryKey: ['buildings', 'all'],
    queryFn: async () => BuildingSchema.array().parse(await api.get('/buildings')),
  });
  const runs = useQuery({
    queryKey: runsKey,
    queryFn: async () => StagSyncRunSchema.array().parse(await api.get('/admin/stag/runs', { limit: 15 })),
    refetchInterval: (query) => (query.state.data?.some((run) => run.status === 'running') ? 2500 : false),
  });
  const launch = useMutation({
    mutationFn: async (body: StagSyncRequest) =>
      StagSyncAcceptedSchema.parse(await api.post('/admin/stag/sync', body)),
    onSuccess: () => client.invalidateQueries({ queryKey: runsKey }),
  });
  const disabled = launch.isPending || runs.data?.some((run) => run.status === 'running');
  const catalog = orderBuildings(buildings.data?.filter((building) => building.source === 'STAG') ?? []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    launch.reset();
    const values = new FormData(event.currentTarget);
    const buildingCodes = values.getAll('building');
    if (!buildingCodes.length || buildingCodes.length > 4) return setError('Vyberte jednu až čtyři budovy.');
    try {
      const request = StagSyncRequestSchema.safeParse({
        kind: 'full',
        buildingCodes,
        from: parsePragueInput(`${values.get('first')}T00:00`),
        to: parsePragueInput(`${addCalendarDays(String(values.get('last')), 1)}T00:00`),
      });
      if (!request.success)
        return setError('Zkontrolujte pořadí dat. Jeden běh může zahrnout nejvýše 92 × 24 hodin.');
      launch.mutate(request.data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Zkontrolujte data.');
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader title="Administrace" />
      <AdminUserRoles account={account} />
      <AdminRooms account={account} />
      <Card>
        <h2 className="text-lg font-semibold">Aktualizovat katalog a rozvrhy STAG</h2>
        <form onSubmit={submit} className="mt-4 space-y-4">
          <fieldset disabled={disabled}>
            <legend className="text-sm font-medium">Budovy</legend>
            {buildings.isPending && <p role="status">Načítám budovy…</p>}
            {buildings.isError && <p role="alert">{buildings.error.message}</p>}
            {catalog?.length === 0 && <p className="text-sm">Katalog zatím neobsahuje žádné budovy STAG.</p>}
            <div className="my-2 grid gap-2 sm:grid-cols-2">
              {catalog?.map((building) => (
                <label key={building.id} className="flex gap-2 text-sm">
                  <input type="checkbox" name="building" value={building.code} />
                  {buildingLabel(building)}
                </label>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                První den
                <Input type="date" name="first" defaultValue={today} required />
              </label>
              <label className="block text-sm">
                Poslední den včetně
                <Input type="date" name="last" defaultValue={addCalendarDays(today, 89)} required />
              </label>
            </div>
          </fieldset>
          <Button type="submit" disabled={disabled || !catalog?.length}>
            Spustit synchronizaci
          </Button>
          {(error || launch.error) && (
            <p role="alert" className="text-sm text-rose-800">
              {error || launch.error?.message}
            </p>
          )}
          {launch.isSuccess && (
            <p role="status" className="text-sm">
              Běh byl přijat. Jeho stav sledujte v přehledu.
            </p>
          )}
        </form>
      </Card>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Poslední běhy</h2>
          <Button variant="outline" disabled={runs.isFetching} onClick={() => void runs.refetch()}>
            Obnovit přehled
          </Button>
        </div>
        {runs.isError && (
          <p role="alert" className="mt-3 text-sm">
            {runs.error.message}
          </p>
        )}
        {runs.isPending && (
          <p role="status" className="mt-3 text-sm">
            Načítám běhy…
          </p>
        )}
        {runs.data?.length === 0 && <p className="mt-3 text-sm">Synchronizace zatím neproběhla.</p>}
        <ul className="mt-3 divide-y divide-slate-200 text-sm">
          {runs.data?.map((run) => (
            <li key={run.id} className="py-3">
              <p className="font-medium">
                {labels[run.status]} · {formatPrague(run.startedAt)}
              </p>
              {run.error && <p className="text-rose-800">Kód výsledku: {run.error}</p>}
            </li>
          ))}
        </ul>
      </Card>
      <Link className="inline-block text-sm text-brand-700 underline" to="/rooms">
        Přejít do katalogu a správy blokací
      </Link>
    </div>
  );
}
