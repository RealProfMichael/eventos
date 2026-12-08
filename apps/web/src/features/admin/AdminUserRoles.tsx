import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AdminCreateUserSchema,
  AdminUpdateUserEmailSchema,
  NewPasswordSchema,
  RoleLabels,
  Roles,
  type AdminUser,
  type EventGroup,
  type Role,
} from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { usersApi } from '@/lib/users';
import { useAuth } from '@/lib/auth';
import { AdminEventGroups, EventGroupMembership } from './AdminEventGroups';

export function AdminUserRoles({ account }: { account: string }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState({ q: '', page: 1 });
  const users = useQuery({
    queryKey: ['admin-users', account, query],
    queryFn: () => usersApi.search(query),
    enabled: open,
    retry: false,
  });
  const result = users.data;
  const groups = useQuery({
    queryKey: ['event-groups', account],
    queryFn: usersApi.eventGroups,
    enabled: open,
  });
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Uživatelé a role</h2>
        <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Skrýt uživatele' : 'Spravovat účty'}
        </Button>
      </div>
      {open && (
        <>
          <NewAccount account={account} groups={groups.data ?? []} />
          <AdminEventGroups account={account} groups={groups.data ?? []} />
          {groups.isError && (
            <p role="alert" className="text-sm text-rose-800">
              Seznam skupin se nepodařilo načíst.
            </p>
          )}
          <form
            className="mt-4 flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setQuery({ q: input.trim(), page: 1 });
            }}
          >
            <label className="min-w-52 flex-1 text-sm font-medium">
              Najít účet podle jména nebo e-mailu
              <Input
                type="search"
                autoComplete="off"
                maxLength={120}
                value={input}
                onChange={(event) => setInput(event.currentTarget.value)}
              />
            </label>
            <Button type="submit" variant="outline">
              Vyhledat
            </Button>
          </form>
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
          {result && (
            <>
              <p role="status" className="mt-3 text-sm text-slate-600">
                {result.total ? `Nalezené účty: ${result.total}` : 'Žádný odpovídající účet.'}
              </p>
              <ul className="divide-y divide-slate-200">
                {result.items.map((user) => (
                  <RoleRow key={user.id} user={user} account={account} groups={groups.data ?? []} />
                ))}
              </ul>
              {result.total > result.pageSize && (
                <nav aria-label="Stránky uživatelů" className="mt-2 flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={result.page <= 1}
                    onClick={() => setQuery({ ...query, page: result.page - 1 })}
                  >
                    Předchozí
                  </Button>
                  <span className="text-sm">
                    Strana {result.page} z {Math.ceil(result.total / result.pageSize)}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={result.page * result.pageSize >= result.total}
                    onClick={() => setQuery({ ...query, page: result.page + 1 })}
                  >
                    Další
                  </Button>
                </nav>
              )}
            </>
          )}
        </>
      )}
    </Card>
  );
}

function RoleRow({ user, account, groups }: { user: AdminUser; account: string; groups: EventGroup[] }) {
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
        {user.disabledAt && <p className="text-sm text-rose-800">Zneplatněný účet</p>}
        <EventGroupMembership user={user} groups={groups} account={account} />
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
      <AccountActions key={user.email} user={user} account={account} />
    </li>
  );
}

function NewAccount({ account, groups }: { account: string; groups: EventGroup[] }) {
  const client = useQueryClient();
  const [error, setError] = useState('');
  const create = useMutation({
    mutationFn: usersApi.create,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-users', account] }),
        client.invalidateQueries({ queryKey: ['audit'] }),
      ]);
    },
  });
  return (
    <details className="mt-4 rounded-lg border border-slate-200 p-3">
      <summary className="cursor-pointer font-medium">Založit účet</summary>
      <form
        autoComplete="off"
        noValidate
        className="mt-3 grid gap-3 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          if (!fields.get('groupId')) fields.delete('groupId');
          const parsed = AdminCreateUserSchema.safeParse(Object.fromEntries(fields));
          setError('');
          create.reset();
          if (!parsed.success) return setError(parsed.error.issues[0].message);
          create.mutate(parsed.data, { onSuccess: () => form.reset() });
        }}
      >
        <label className="text-sm">
          Jméno
          <Input name="name" required />
        </label>
        <label className="text-sm">
          E-mail
          <Input name="email" type="email" required />
        </label>
        <label className="text-sm">
          Počáteční heslo
          <Input type="password" name="password" required />
        </label>
        <label className="text-sm">
          Role nového účtu
          <select
            name="role"
            defaultValue="MEMBER"
            className="block h-10 w-full rounded-lg border border-slate-300 px-2"
          >
            {Roles.map((role) => (
              <option key={role} value={role}>
                {RoleLabels[role]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Skupina nového účtu
          <select name="groupId" className="block h-10 w-full rounded-lg border border-slate-300 px-2">
            <option value="">Bez skupiny</option>
            {groups.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={create.isPending}>
          Vytvořit účet
        </Button>
        {(error || create.error) && (
          <p role="alert" className="text-sm text-rose-800">
            {error || create.error?.message}
          </p>
        )}
        {create.isSuccess && (
          <p role="status" className="text-sm">
            Účet byl založen.
          </p>
        )}
      </form>
    </details>
  );
}

type AccountChange = { password: string } | { email: string } | 'remove' | 'restore';

function AccountActions({ user, account }: { user: AdminUser; account: string }) {
  const client = useQueryClient();
  const { logout } = useAuth();
  const ownAccount = user.id === account;
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const changed = useMutation({
    mutationFn: async (input: AccountChange) => {
      if (input === 'remove') return usersApi.remove(user.id);
      if (input === 'restore') return usersApi.setActive(user.id, true);
      if ('password' in input) return usersApi.resetPassword(user.id, input.password);
      return usersApi.updateEmail(user.id, input.email);
    },
    onSuccess: async (_result, input) => {
      if (typeof input === 'object' && 'email' in input && ownAccount) {
        logout();
        return;
      }
      setConfirm(false);
      if (input !== 'remove') {
        setSuccess(input === 'restore' ? 'Přístup byl obnoven.' : 'Změna byla uložena.');
      }
      await Promise.all(
        ['admin-users', 'audit', 'events', 'dashboard'].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  const start = () => {
    setError('');
    setSuccess('');
    changed.reset();
  };
  return (
    <details className="sm:col-span-2">
      <summary className="cursor-pointer text-sm text-brand-700">Správa účtu</summary>
      <form
        autoComplete="off"
        noValidate
        className="flex flex-wrap items-end gap-2 py-2"
        onSubmit={(event) => {
          event.preventDefault();
          start();
          const parsed = AdminUpdateUserEmailSchema.safeParse(
            Object.fromEntries(new FormData(event.currentTarget)),
          );
          if (!parsed.success) return setError(parsed.error.issues[0].message);
          if (parsed.data.email === user.email) return;
          changed.mutate(parsed.data);
        }}
      >
        <label className="text-sm">
          E-mail účtu
          <Input type="email" name="email" defaultValue={user.email} required />
        </label>
        <Button type="submit" size="sm" variant="outline" disabled={changed.isPending}>
          Uložit e-mail
        </Button>
        {ownAccount && <p className="w-full text-xs text-slate-600">Po změně se přihlaste novým e-mailem.</p>}
      </form>
      {!ownAccount && (
        <>
          <form
            autoComplete="off"
            noValidate
            className="flex flex-wrap items-end gap-2 py-2"
            onSubmit={(event) => {
              event.preventDefault();
              start();
              const form = event.currentTarget;
              const parsed = NewPasswordSchema.safeParse(new FormData(form).get('password'));
              if (!parsed.success) return setError(parsed.error.issues[0].message);
              changed.mutate({ password: parsed.data }, { onSuccess: () => form.reset() });
            }}
          >
            <label className="text-sm">
              Nové heslo pro {user.name}
              <Input type="password" name="password" required />
            </label>
            <Button type="submit" size="sm" variant="outline" disabled={changed.isPending}>
              Nastavit heslo
            </Button>
          </form>
          {user.disabledAt && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={changed.isPending}
              onClick={() => {
                start();
                changed.mutate('restore');
              }}
            >
              Obnovit přístup
            </Button>
          )}
          {confirm ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <p>
                Zrušit účet {user.name}? Přihlášení a údaje účtu se odstraní. Historie akcí zůstane bez jména
                tohoto uživatele.
              </p>
              <Button
                type="button"
                size="sm"
                disabled={changed.isPending}
                onClick={() => changed.mutate('remove')}
              >
                Potvrdit zrušení účtu
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setConfirm(false)}>
                Zpět
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={changed.isPending}
              onClick={() => {
                start();
                setConfirm(true);
              }}
            >
              Zrušit účet
            </Button>
          )}
        </>
      )}
      {(error || changed.error) && (
        <p role="alert" className="mt-2 text-sm text-rose-800">
          {error || changed.error?.message}
        </p>
      )}
      {success && (
        <p role="status" className="mt-2 text-sm">
          {success}
        </p>
      )}
    </details>
  );
}
