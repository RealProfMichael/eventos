import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AdminRoomListSchema,
  AdminRoomSchema,
  type AdminRoom,
  type AdminRoomQuery,
  type AdminRoomUpdate,
} from '@eventos/shared';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { api } from '@/lib/api';

export function AdminRooms({ account }: { account: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState<AdminRoomQuery>({ status: 'ACTIVE', page: 1, pageSize: 25 });
  const list = useQuery({
    queryKey: ['admin-rooms', account, query],
    queryFn: async () => AdminRoomListSchema.parse(await api.get('/admin/rooms', query)),
    enabled: open,
    retry: false,
  });
  const result = list.data;
  return (
    <Card>
      <details onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary className="cursor-pointer text-lg font-semibold">Správa místností</summary>
        <form
          className="mt-4 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setQuery({
              ...query,
              q: String(form.get('q')).trim(),
              status: form.get('status') as AdminRoomQuery['status'],
              page: 1,
            });
          }}
        >
          <label className="text-sm font-medium">
            Kód místnosti nebo budovy
            <Input type="search" name="q" maxLength={120} />
          </label>
          <label className="text-sm font-medium">
            Stav
            <select
              name="status"
              defaultValue="ACTIVE"
              className="block h-10 rounded-lg border border-slate-300 px-2"
            >
              <option value="ACTIVE">Aktivní</option>
              <option value="INACTIVE">Vyřazené a neaktivní</option>
              <option value="ALL">Všechny</option>
            </select>
          </label>
          <Button type="submit" variant="outline">
            Vyhledat místnosti
          </Button>
        </form>
        {list.isPending && (
          <p role="status" className="mt-3 text-sm">
            Načítám místnosti…
          </p>
        )}
        {list.isError && (
          <p role="alert" className="mt-3 text-sm text-rose-800">
            {list.error.message}
          </p>
        )}
        {result && (
          <>
            <p role="status" className="mt-3 text-sm text-slate-600">
              {result.total ? `Nalezené místnosti: ${result.total}` : 'Žádná odpovídající místnost.'}
            </p>
            <ul className="divide-y divide-slate-200">
              {result.items.map((room) => (
                <RoomSettings key={`${room.id}:${room.approvalOverride}`} room={room} />
              ))}
            </ul>
            {result.total > result.pageSize && (
              <nav aria-label="Stránky místností" className="mt-2 flex flex-wrap items-center gap-2">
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
      </details>
    </Card>
  );
}

function RoomSettings({ room }: { room: AdminRoom }) {
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const change = useMutation({
    mutationFn: async (body: AdminRoomUpdate) =>
      AdminRoomSchema.parse(await api.patch(`/admin/rooms/${encodeURIComponent(room.id)}`, body)),
    onSuccess: async () => {
      setConfirm(false);
      await Promise.all(
        ['admin-rooms', 'rooms', 'availability', 'audit'].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  return (
    <li className="space-y-2 py-3">
      <Link to={`/rooms/${room.id}`} className="font-medium text-brand-700 underline">
        {room.buildingCode} / {room.code}
      </Link>
      <p className="text-sm text-slate-600">
        {room.archivedAt ? 'Vyřazená správcem' : room.catalogActive ? 'Aktivní' : 'Neaktivní v katalogu'}
        {' · '}
        {room.requiresApproval ? 'Vyžaduje schválení' : 'Automatické potvrzení'}
      </p>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('approval');
          change.mutate({ approvalOverride: value === 'default' ? null : value === 'required' });
        }}
      >
        <label className="text-sm font-medium">
          Schvalování místnosti {room.code}
          <select
            name="approval"
            defaultValue={
              room.approvalOverride == null ? 'default' : room.approvalOverride ? 'required' : 'automatic'
            }
            className="block h-9 rounded-lg border border-slate-300 px-2"
          >
            <option value="default">Podle katalogu</option>
            <option value="required">Vyžadovat schválení</option>
            <option value="automatic">Automaticky potvrdit</option>
          </select>
        </label>
        <Button type="submit" size="sm" variant="outline" disabled={change.isPending}>
          Uložit pravidlo
        </Button>
        {room.archivedAt ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={change.isPending}
            onClick={() => change.mutate({ archived: false })}
          >
            Zrušit vyřazení
          </Button>
        ) : confirm ? (
          <>
            <Button
              type="button"
              size="sm"
              disabled={change.isPending}
              onClick={() => change.mutate({ archived: true })}
            >
              Potvrdit vyřazení
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setConfirm(false)}>
              Zpět
            </Button>
          </>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={() => setConfirm(true)}>
            Vyřadit z rezervací
          </Button>
        )}
      </form>
      {change.isError && (
        <p role="alert" className="text-sm text-rose-800">
          {change.error.message}
        </p>
      )}
    </li>
  );
}
