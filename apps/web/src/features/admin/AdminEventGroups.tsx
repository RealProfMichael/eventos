import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreateEventGroupSchema, EventGroupSchema, type AdminUser, type EventGroup } from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { usersApi } from '@/lib/users';

export function AdminEventGroups({ account, groups }: { account: string; groups: EventGroup[] }) {
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const create = useMutation({
    mutationFn: async (name: string) => EventGroupSchema.parse(await api.post('/event-groups', { name })),
    onSuccess: async () => {
      setName('');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['event-groups', account] }),
        client.invalidateQueries({ queryKey: ['audit'] }),
      ]);
    },
  });
  return (
    <div className="mt-4 border-t border-slate-200 pt-3">
      <h3 className="text-sm font-semibold">Skupiny pro interní akce</h3>
      <form
        className="mt-2 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const parsed = CreateEventGroupSchema.safeParse({ name });
          setError(parsed.success ? '' : 'Název skupiny musí mít 2 až 80 znaků.');
          if (parsed.success) create.mutate(parsed.data.name);
        }}
      >
        <label className="text-sm font-medium">
          Název skupiny
          <Input value={name} onChange={(event) => setName(event.currentTarget.value)} maxLength={80} />
        </label>
        <Button type="submit" variant="outline" disabled={create.isPending}>
          Založit skupinu
        </Button>
      </form>
      {(error || create.isError) && (
        <p role="alert" className="mt-1 text-sm text-rose-800">
          {error || create.error?.message}
        </p>
      )}
      {groups.length ? (
        <ul className="mt-3 space-y-2">
          {groups.map((group) => (
            <GroupRow key={group.id} group={group} />
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-600">Zatím nebyla založena žádná skupina.</p>
      )}
    </div>
  );
}

function GroupRow({ group }: { group: EventGroup }) {
  const client = useQueryClient();
  const [mode, setMode] = useState<'rename' | 'remove'>();
  const [validationError, setValidationError] = useState('');
  const change = useMutation({
    mutationFn: (input: { name: string } | 'remove') =>
      input === 'remove' ? usersApi.removeGroup(group.id) : usersApi.renameGroup(group.id, input.name),
    onSuccess: async () => {
      setMode(undefined);
      await Promise.all(
        ['event-groups', 'admin-users', 'audit'].map((key) => client.invalidateQueries({ queryKey: [key] })),
      );
    },
  });
  const open = (next?: typeof mode) => {
    change.reset();
    setValidationError('');
    setMode(next);
  };
  return (
    <li className="space-y-2 rounded-lg border border-slate-200 p-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{group.name}</span>
        {!mode && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              aria-label={`Přejmenovat skupinu ${group.name}`}
              onClick={() => open('rename')}
            >
              Přejmenovat
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label={`Zrušit skupinu ${group.name}`}
              onClick={() => open('remove')}
            >
              Zrušit skupinu
            </Button>
          </div>
        )}
      </div>
      {mode === 'rename' && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = CreateEventGroupSchema.safeParse({
              name: new FormData(event.currentTarget).get('name'),
            });
            setValidationError(parsed.success ? '' : 'Název skupiny musí mít 2 až 80 znaků.');
            if (parsed.success) change.mutate(parsed.data);
          }}
        >
          <label>
            Nový název
            <Input name="name" defaultValue={group.name} maxLength={80} required />
          </label>
          <Button size="sm" type="submit" disabled={change.isPending}>
            Uložit název
          </Button>
          <Button
            size="sm"
            type="button"
            variant="outline"
            disabled={change.isPending}
            onClick={() => open()}
          >
            Zpět
          </Button>
        </form>
      )}
      {mode === 'remove' && (
        <div className="flex flex-wrap items-center gap-2">
          <p>Členství v této skupině zaniknou. Skupinu lze zrušit, jen pokud ji nepoužívá žádná akce.</p>
          <Button
            size="sm"
            variant="destructive"
            disabled={change.isPending}
            onClick={() => change.mutate('remove')}
          >
            Potvrdit zrušení skupiny
          </Button>
          <Button size="sm" variant="outline" disabled={change.isPending} onClick={() => open()}>
            Zpět
          </Button>
        </div>
      )}
      {(validationError || change.error) && (
        <p role="alert" className="text-rose-800">
          {validationError || change.error?.message}
        </p>
      )}
    </li>
  );
}

export function EventGroupMembership({
  user,
  groups,
  account,
}: {
  user: AdminUser;
  groups: EventGroup[];
  account: string;
}) {
  const client = useQueryClient();
  const [groupId, setGroupId] = useState('');
  const member = !!user.groupIds?.includes(groupId);
  const update = useMutation({
    mutationFn: () => usersApi.updateGroup(user.id, { groupId, member: !member }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['admin-users', account] });
      await client.invalidateQueries({ queryKey: ['audit'] });
    },
  });
  if (!groups.length) return <p className="text-sm text-slate-600">Bez skupiny</p>;
  const names = groups.filter((group) => user.groupIds?.includes(group.id)).map(({ name }) => name);
  return (
    <div className="space-y-1">
      <p className="text-sm text-slate-600">
        {names.length ? `Skupiny: ${names.join(', ')}` : 'Bez skupiny'}
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (groupId) update.mutate();
        }}
      >
        <select
          aria-label={`Skupina účtu ${user.email}`}
          value={groupId}
          className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm"
          onChange={(event) => {
            setGroupId(event.currentTarget.value);
            update.reset();
          }}
        >
          <option value="">Vyberte skupinu</option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
        <Button type="submit" size="sm" variant="outline" disabled={!groupId || update.isPending}>
          {member ? 'Odebrat ze skupiny' : 'Přidat do skupiny'}
        </Button>
      </form>
      {update.isError && (
        <p role="alert" className="text-sm text-rose-800">
          {update.error.message}
        </p>
      )}
    </div>
  );
}
