import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AuditQuerySchema,
  RoomSchema,
  formatPrague,
  summarizeChanges,
  type AuditQuery,
} from '@eventos/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, PageHeader } from '@/components/ui/primitives';
import { auditApi } from '@/lib/audit';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const entities: Record<string, string> = {
  Event: 'Akce',
  Reservation: 'Rezervace',
  Registration: 'Přihláška',
  RoomBlock: 'Blokace místnosti',
  Room: 'Místnost',
  EventGroup: 'Skupina akcí',
  User: 'Uživatel',
};
const actions: Record<string, string> = {
  room_settings_changed: 'Změna nastavení místnosti',
  event_group_created: 'Založení skupiny',
  event_group_renamed: 'Přejmenování skupiny',
  event_group_deleted: 'Zrušení skupiny',
  event_group_membership_changed: 'Změna členství ve skupině',
  account_removed: 'Zrušení účtu',
  email_changed: 'Změna e-mailu',
  account_created: 'Založení účtu',
  account_disabled: 'Zneplatnění účtu',
  account_reactivated: 'Obnovení účtu',
  password_reset: 'Změna hesla administrátorem',
  image_changed: 'Změna náhledového obrázku',
  created: 'Vytvořeno',
  updated: 'Upraveno',
  changed: 'Přesunuto nebo upraveno',
  published: 'Zveřejněno',
  cancelled: 'Zrušeno',
  deleted: 'Odstraněno',
  approved: 'Schváleno',
  rejected: 'Zamítnuto',
  promoted: 'Přijato z čekací listiny',
  role_changed: 'Změněna role',
};
const actors = { USER: 'Uživatel', AI: 'AI asistent', SYSTEM: 'Systém' };
const selectClass = 'mt-1 block h-10 w-full rounded-lg border border-slate-300 bg-white px-3';

export function AuditPage() {
  const { user } = useAuth();
  return user ? <AuditHistory account={user.id} role={user.role} key={`${user.id}:${user.role}`} /> : null;
}

function AuditHistory({ account, role }: { account: string; role: string }) {
  const [filter, setFilter] = useState<AuditQuery>({});
  const entries = useQuery({
    queryKey: ['audit', account, role, filter],
    queryFn: () => auditApi.list(filter),
    retry: false,
  });
  const rooms = useQuery({
    queryKey: ['rooms', 'all'],
    queryFn: async () => RoomSchema.array().parse(await api.get('/rooms')),
    enabled: !!entries.data?.some(
      (entry) => entry.entityType === 'Reservation' || entry.entityType === 'RoomBlock',
    ),
  });
  const roomNames = new Map(rooms.data?.map((room) => [room.id, `${room.buildingCode} / ${room.code}`]));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setFilter(
      AuditQuerySchema.parse({
        entityType: form.get('entityType') || undefined,
        actorType: form.get('actorType') || undefined,
        entityId: String(form.get('entityId') ?? '').trim() || undefined,
      }),
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader title="Historie změn" />
      <Card>
        <form className="space-y-3" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm">
              Typ záznamu
              <select name="entityType" className={selectClass}>
                <option value="">Všechny typy</option>
                {Object.entries(entities).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Kdo změnu provedl
              <select name="actorType" className={selectClass}>
                <option value="">Všichni</option>
                {Object.entries(actors).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              ID záznamu
              <Input name="entityId" className="mt-1" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Použít filtry</Button>
            <Button
              type="button"
              variant="outline"
              disabled={entries.isFetching}
              onClick={() => void entries.refetch()}
            >
              Obnovit historii
            </Button>
          </div>
        </form>
      </Card>
      {entries.isPending && <LoadingState label="Načítám historii…" />}
      {entries.isError && <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />}
      {entries.data?.length === 0 && <EmptyState title="Pro tento výběr nejsou žádné změny" />}
      <ol className="space-y-3">
        {entries.data?.map((entry) => {
          const changes = summarizeChanges(entry.changes, roomNames);
          return (
            <li key={entry.id}>
              <Card>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-semibold">
                    {entities[entry.entityType] ?? entry.entityType} · {actions[entry.action] ?? entry.action}
                  </h2>
                  <Badge>
                    {entry.actorId === account
                      ? `${actors[entry.actorType]} · vy`
                      : entry.actorName
                        ? `${actors[entry.actorType]} · ${entry.actorName}`
                        : actors[entry.actorType]}
                  </Badge>
                </div>
                <p className="mt-1 text-sm text-slate-600">{formatPrague(entry.createdAt)}</p>
                {changes.length > 0 && (
                  <dl className="mt-3 space-y-2 text-sm">
                    {changes.map(({ label, before, after }) => (
                      <div key={label}>
                        <dt className="font-medium">{label}</dt>
                        <dd className="break-words text-slate-700">
                          {before} → {after}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
                {role === 'ADMIN' && (
                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium">Technický záznam</summary>
                    <p className="mt-2 break-all">Záznam {entry.entityId}</p>
                    {entry.actorId && <p className="mb-2 break-all">Účet {entry.actorId}</p>}
                    <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs">
                      {JSON.stringify(entry.changes, null, 2)}
                    </pre>
                  </details>
                )}
              </Card>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
