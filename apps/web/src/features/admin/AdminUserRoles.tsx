import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RoleLabels, Roles, type Role, type User } from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { usersApi } from '@/lib/users';

export function AdminUserRoles({ account }: { account: string }) {
  const [open, setOpen] = useState(false);
  const users = useQuery({
    queryKey: ['admin-users', account],
    queryFn: usersApi.list,
    enabled: open,
    retry: false,
  });
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Uživatelé a role</h2>
        <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Skrýt uživatele' : 'Spravovat role'}
        </Button>
      </div>
      {open && (
        <>
          {users.isPending && (
            <p role="status" className="mt-3 text-sm">
              Načítám uživatele…
            </p>
          )}
          {users.isError && (
            <div className="mt-3 space-y-2">
              <p role="alert" className="text-sm text-rose-800">
                {users.error.message}
              </p>
              <Button type="button" variant="outline" onClick={() => void users.refetch()}>
                Obnovit seznam
              </Button>
            </div>
          )}
          <ul className="mt-3 divide-y divide-slate-200">
            {users.data?.map((user) => (
              <RoleRow key={user.id} user={user} account={account} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function RoleRow({ user, account }: { user: User; account: string }) {
  const client = useQueryClient();
  const [selection, setSelection] = useState<Role>();
  const save = useMutation({
    mutationFn: (role: Role) => usersApi.updateRole(user.id, { role }),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-users', account] }),
        client.invalidateQueries({ queryKey: ['audit'] }),
      ]);
      setSelection(undefined);
    },
  });
  return (
    <li className="space-y-2 py-3 sm:grid sm:grid-cols-[1fr_auto] sm:items-center sm:gap-4 sm:space-y-0">
      <div className="min-w-0">
        <p className="break-words font-medium">{user.name}</p>
        <p className="break-all text-sm text-slate-600">{user.email}</p>
      </div>
      {user.id === account ? (
        <p className="text-sm">{RoleLabels[user.role]} · Váš účet</p>
      ) : (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (selection && selection !== user.role && !save.isPending) save.mutate(selection);
          }}
        >
          <select
            aria-label={`Role účtu ${user.email}`}
            value={selection ?? user.role}
            disabled={save.isPending}
            className="min-h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm"
            onChange={(event) => {
              save.reset();
              setSelection(event.currentTarget.value as Role);
            }}
          >
            {Roles.map((role) => (
              <option value={role} key={role}>
                {RoleLabels[role]}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            type="submit"
            variant="outline"
            disabled={!selection || selection === user.role || save.isPending}
          >
            Uložit roli
          </Button>
          {save.isError && (
            <p role="alert" className="w-full text-sm text-rose-800">
              {save.error.message}
            </p>
          )}
          {save.isSuccess && (
            <p role="status" className="w-full text-sm text-emerald-800">
              Role byla uložena.
            </p>
          )}
        </form>
      )}
    </li>
  );
}
