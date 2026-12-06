import type { Role, Room, StagSyncRequest, User } from '@eventos/shared';
import { RoleLabels, Roles, formatPrague } from '@eventos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, PageHeader } from '@/components/ui/primitives';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { roomBlocksApi } from '@/lib/room-blocks';
import { stagApi } from '@/lib/stag';
import { usersApi } from '@/lib/users';
import { api } from '@/lib/api';

function UsersTab() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => usersApi.list(),
    retry: false,
  });
  const updateRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => usersApi.updateRole(id, { role }),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      toast.success('Role byla změněna');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Změna role selhala');
    },
  });

  if (users.isPending) return <LoadingState label="Načítám uživatele…" />;
  if (users.isError) return <ErrorState error={users.error} onRetry={() => void users.refetch()} />;
  if (!users.data?.length) return <EmptyState title="Žádní uživatelé" />;

  return (
    <Card className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-left text-sm">
        <thead>
          <tr className="border-b text-slate-500">
            <th className="py-2 pr-3 font-medium">E-mail</th>
            <th className="py-2 pr-3 font-medium">Jméno</th>
            <th className="py-2 font-medium">Role</th>
          </tr>
        </thead>
        <tbody>
          {users.data.map((row: User) => (
            <tr key={row.id} className="border-b last:border-0">
              <td className="py-3 pr-3">{row.email}</td>
              <td className="py-3 pr-3">{row.name}</td>
              <td className="py-3">
                <Select
                  value={row.role}
                  disabled={updateRole.isPending}
                  onValueChange={(role) => updateRole.mutate({ id: row.id, role: role as Role })}
                >
                  <SelectTrigger aria-label={`Role uživatele ${row.email}`} className="w-52">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Roles.map((role) => (
                      <SelectItem key={role} value={role} disabled={row.id === user?.id && role !== 'ADMIN'}>
                        {RoleLabels[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function StagTab() {
  const queryClient = useQueryClient();
  const [buildingCodes, setBuildingCodes] = useState('J');
  const runs = useQuery({
    queryKey: ['admin', 'stag', 'runs'],
    queryFn: () => stagApi.runs({ limit: 20 }),
    retry: false,
    refetchInterval: (query) => (query.state.data?.some((run) => run.status === 'running') ? 1000 : false),
  });
  const sync = useMutation({
    mutationFn: (body: StagSyncRequest) => stagApi.sync(body),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin', 'stag', 'runs'] });
      toast.success('Synchronizace byla zařazena');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Synchronizace selhala');
    },
  });

  const running = runs.data?.some((run) => run.status === 'running');
  const start = () => {
    const from = new Date();
    const to = new Date(from.getTime() + 30 * 86_400_000);
    const codes = buildingCodes
      .split(/[,\s]+/)
      .map((code) => code.trim())
      .filter(Boolean);
    sync.mutate({
      kind: 'full',
      buildingCodes: codes.length ? codes : ['J'],
      from: from.toISOString(),
      to: to.toISOString(),
    });
  };

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-3">
        <div className="min-w-[12rem] flex-1">
          <label htmlFor="stag-buildings" className="mb-1 block text-sm font-medium">
            Kódy budov
          </label>
          <Input
            id="stag-buildings"
            value={buildingCodes}
            onChange={(e) => setBuildingCodes(e.target.value)}
            placeholder="J, A"
          />
        </div>
        <Button type="button" onClick={start} disabled={sync.isPending || running}>
          {running ? 'Synchronizace probíhá…' : 'Spustit synchronizaci'}
        </Button>
      </Card>

      {runs.isPending ? (
        <LoadingState label="Načítám běhy synchronizace…" />
      ) : runs.isError ? (
        <ErrorState error={runs.error} onRetry={() => void runs.refetch()} />
      ) : !runs.data?.length ? (
        <EmptyState title="Zatím žádné běhy" description="Spusťte ruční synchronizaci." />
      ) : (
        <Card className="space-y-3">
          {runs.data.map((run) => (
            <div
              key={run.id}
              className="flex flex-wrap items-center gap-2 border-b pb-3 last:border-0 last:pb-0"
            >
              <time dateTime={run.startedAt} className="text-sm font-medium">
                {formatPrague(run.startedAt)}
              </time>
              <Badge
                className={
                  run.status === 'success'
                    ? 'bg-emerald-100 text-emerald-800'
                    : run.status === 'failed'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-900'
                }
              >
                {run.status === 'success' ? 'úspěch' : run.status === 'failed' ? 'chyba' : 'běží'}
              </Badge>
              <span className="text-sm text-slate-600">{run.kind}</span>
              {run.error && <span className="text-sm text-rose-700">{run.error}</span>}
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

function BlocksTab() {
  const queryClient = useQueryClient();
  const rooms = useQuery({
    queryKey: ['rooms', 'all'],
    queryFn: () => api.get<Room[]>('/rooms'),
    retry: false,
  });
  const blocks = useQuery({
    queryKey: ['room-blocks'],
    queryFn: () => roomBlocksApi.list(),
    retry: false,
  });
  const [roomId, setRoomId] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [reason, setReason] = useState('');
  const [lastAffected, setLastAffected] = useState<string[]>([]);

  const roomOptions = useMemo(() => rooms.data ?? [], [rooms.data]);

  const create = useMutation({
    mutationFn: () =>
      roomBlocksApi.create({
        roomId,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        reason,
      }),
    onSuccess: async (result) => {
      setLastAffected(result.affectedReservationIds);
      setReason('');
      await queryClient.invalidateQueries({ queryKey: ['room-blocks'] });
      toast.success(
        result.affectedReservationIds.length
          ? `Blokace uložena, zasažené rezervace: ${result.affectedReservationIds.length}`
          : 'Blokace uložena bez dopadu na rezervace',
      );
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Blokaci se nepodařilo uložit');
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => roomBlocksApi.remove(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['room-blocks'] });
      toast.success('Blokace odstraněna (přihlašování se samo neotevře)');
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : 'Blokaci se nepodařilo odstranit');
    },
  });

  return (
    <div className="space-y-4">
      <Card className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <label htmlFor="block-room" className="mb-1 block text-sm font-medium">
            Místnost
          </label>
          <Select value={roomId || undefined} onValueChange={setRoomId}>
            <SelectTrigger id="block-room" className="w-full">
              <SelectValue placeholder="Vyberte místnost" />
            </SelectTrigger>
            <SelectContent>
              {roomOptions.map((room) => (
                <SelectItem key={room.id} value={room.id}>
                  {room.buildingCode}
                  {room.code}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="block-from" className="mb-1 block text-sm font-medium">
            Od
          </label>
          <Input
            id="block-from"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="block-to" className="mb-1 block text-sm font-medium">
            Do
          </label>
          <Input
            id="block-to"
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="block-reason" className="mb-1 block text-sm font-medium">
            Důvod
          </label>
          <Input
            id="block-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="výpadek, údržba…"
          />
        </div>
        <div className="md:col-span-2 xl:col-span-4">
          <Button
            type="button"
            disabled={!roomId || !startsAt || !endsAt || reason.trim().length < 3 || create.isPending}
            onClick={() => create.mutate()}
          >
            Přidat blokaci
          </Button>
          {lastAffected.length > 0 && (
            <p className="mt-2 text-sm text-amber-800" role="status">
              Poslední blokace zasáhla rezervace: {lastAffected.join(', ')}
            </p>
          )}
        </div>
      </Card>

      {blocks.isPending || rooms.isPending ? (
        <LoadingState label="Načítám blokace…" />
      ) : blocks.isError ? (
        <ErrorState error={blocks.error} onRetry={() => void blocks.refetch()} />
      ) : !blocks.data?.length ? (
        <EmptyState title="Žádné blokace" description="Zatím není evidovaný výpadek místnosti." />
      ) : (
        <Card className="space-y-3">
          {blocks.data.map((block) => {
            const room = roomOptions.find((item) => item.id === block.roomId);
            return (
              <div
                key={block.id}
                className="flex flex-wrap items-start justify-between gap-3 border-b pb-3 last:border-0 last:pb-0"
              >
                <div>
                  <p className="font-medium">{room ? `${room.buildingCode}${room.code}` : block.roomId}</p>
                  <p className="text-sm text-slate-600">
                    {formatPrague(block.startsAt)} – {formatPrague(block.endsAt)}
                  </p>
                  <p className="mt-1 text-sm">{block.reason}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(block.id)}
                >
                  Odstranit
                </Button>
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}

export function AdminPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole('ADMIN');
  const canBlocks = hasRole('ADMIN', 'SPACE_MANAGER');
  const defaultTab = isAdmin ? 'users' : 'blocks';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Administrace"
        description="Uživatelé a role, synchronizace STAG a blokace místností."
      />
      <Tabs defaultValue={defaultTab}>
        <TabsList>
          {isAdmin && <TabsTrigger value="users">Uživatelé</TabsTrigger>}
          {isAdmin && <TabsTrigger value="stag">STAG synchronizace</TabsTrigger>}
          {canBlocks && <TabsTrigger value="blocks">Blokace</TabsTrigger>}
        </TabsList>
        {isAdmin && (
          <TabsContent value="users" className="mt-4">
            <UsersTab />
          </TabsContent>
        )}
        {isAdmin && (
          <TabsContent value="stag" className="mt-4">
            <StagTab />
          </TabsContent>
        )}
        {canBlocks && (
          <TabsContent value="blocks" className="mt-4">
            <BlocksTab />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
