import { useId, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AuditQuerySchema,
  RoomSchema,
  formatPrague,
  parsePragueInput,
  summarizeChanges,
  type AuditQuery,
  type Role,
} from '@eventos/shared';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, PageHeader } from '@/components/ui/primitives';
import { auditApi } from '@/lib/audit';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const entities: Record<string, string> = {
  Event: 'Akce',
  Reservation: 'Rezervace',
  Registration: 'Přihláška',
  RoomBlock: 'Blokace místnosti',
  User: 'Uživatel',
};
const actions: Record<string, string> = {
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
  if (!user) return null;
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader title="Historie změn" />
      <AuditHistory account={user.id} role={user.role} key={`${user.id}:${user.role}`} />
    </div>
  );
}

function period(form: FormData) {
  const first = String(form.get('from') ?? '');
  const last = String(form.get('to') ?? '');
  if (first && last && first > last) throw new Error('Datum od musí být stejné nebo dřívější než datum do.');
  const next = last ? new Date(`${last}T00:00:00Z`) : undefined;
  if (next) next.setUTCDate(next.getUTCDate() + 1);
  return {
    from: first ? parsePragueInput(`${first}T00:00`) : undefined,
    to: next ? parsePragueInput(`${next.toISOString().slice(0, 10)}T00:00`) : undefined,
  };
}

export function AuditHistory({ account, role, eventId }: { account: string; role: Role; eventId?: string }) {
  const heading = useId();
  const [filter, setFilter] = useState<AuditQuery>({});
  const [filterError, setFilterError] = useState('');
  const query = { ...filter, eventId: eventId ?? filter.eventId };
  const entries = useQuery({
    queryKey: ['audit', account, role, query],
    queryFn: () => auditApi.list(query),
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
    try {
      setFilter(
        AuditQuerySchema.parse({
          entityType: form.get('entityType') || undefined,
          actorType: form.get('actorType') || undefined,
          action: form.get('action') || undefined,
          eventId: String(form.get('eventId') ?? '').trim() || undefined,
          entityId: String(form.get('entityId') ?? '').trim() || undefined,
          ...period(form),
        }),
      );
      setFilterError('');
    } catch (error) {
      setFilterError(error instanceof Error ? error.message : 'Zkontrolujte zadané filtry.');
    }
  }

  const unavailable = entries.error instanceof ApiError && [401, 403, 404].includes(entries.error.status);
  const EntryHeading = eventId ? 'h3' : 'h2';

  return (
    <section
      className="min-w-0 space-y-4"
      aria-labelledby={eventId ? heading : undefined}
      aria-label={eventId ? undefined : 'Přehled změn'}
    >
      {eventId && (
        <h2 id={heading} className="text-lg font-semibold">
          Historie změn
        </h2>
      )}
      <Card>
        <form
          className="space-y-3"
          onSubmit={submit}
          onReset={() => {
            setFilter({});
            setFilterError('');
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            {!eventId && (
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
            )}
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
            {!eventId && (
              <>
                <label className="text-sm">
                  Druh změny
                  <select name="action" className={selectClass}>
                    <option value="">Všechny změny</option>
                    {Object.entries(actions).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  ID akce
                  <Input name="eventId" className="mt-1" />
                </label>
                <label className="text-sm">
                  ID záznamu
                  <Input name="entityId" className="mt-1" />
                </label>
              </>
            )}
            <label className="min-w-0 text-sm">
              Datum od
              <Input type="date" name="from" className="mt-1" />
            </label>
            <label className="min-w-0 text-sm">
              Datum do
              <Input type="date" name="to" className="mt-1" />
            </label>
          </div>
          {filterError && (
            <p role="alert" className="text-sm text-rose-700">
              {filterError}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit">Použít filtry</Button>
            <Button type="reset" variant="outline">
              Zrušit filtry
            </Button>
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
      {unavailable ? (
        <EmptyState title="Historie není dostupná" />
      ) : entries.isError ? (
        <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />
      ) : entries.data?.length === 0 ? (
        <EmptyState
          title={
            Object.values(filter).some(Boolean)
              ? 'Pro tento výběr nejsou žádné změny'
              : 'Zatím nejsou zaznamenané žádné změny'
          }
        />
      ) : (
        entries.data && (
          <ol className="space-y-3 border-l border-slate-200 pl-3 sm:pl-5">
            {entries.data.map((entry) => {
              const changes = summarizeChanges(entry.changes, roomNames);
              return (
                <li key={entry.id}>
                  <Card>
                    <div className="flex flex-wrap items-center gap-2">
                      <EntryHeading className="font-semibold">
                        {entities[entry.entityType] ?? entry.entityType} ·{' '}
                        {actions[entry.action] ?? entry.action}
                      </EntryHeading>
                      <Badge
                        className={entry.actorType === 'AI' ? 'bg-violet-100 text-violet-900' : undefined}
                      >
                        {entry.actorId === account
                          ? `${actors[entry.actorType]} · vy`
                          : entry.actorName
                            ? `${actors[entry.actorType]} · ${entry.actorName}`
                            : actors[entry.actorType]}
                      </Badge>
                    </div>
                    <time dateTime={entry.createdAt} className="mt-1 block text-sm text-slate-600">
                      {formatPrague(entry.createdAt)}
                    </time>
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
        )
      )}
    </section>
  );
}
