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
      await client.invalidateQueries({ queryKey: ['event-groups', account] });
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
      {groups.length > 0 && (
        <p className="mt-1 text-sm text-slate-600">{groups.map(({ name }) => name).join(', ')}</p>
      )}
    </div>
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
  if (!groups.length) return null;
  const names = groups.filter((group) => user.groupIds?.includes(group.id)).map(({ name }) => name);
  return (
    <div className="space-y-1">
      {names.length > 0 && <p className="text-sm text-slate-600">Skupiny: {names.join(', ')}</p>}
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
