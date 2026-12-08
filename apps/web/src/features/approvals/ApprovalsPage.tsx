import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import {
  ConflictCheckResultSchema,
  DecideReservationSchema,
  ReservationApprovalItemSchema,
  ReservationSchema,
  RoomSchema,
  formatPrague,
} from '@eventos/shared';
import type { z } from 'zod';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, PageHeader } from '@/components/ui/primitives';
import { api, ApiError, tokenStorage } from '@/lib/api';
import { useAuth } from '@/lib/auth';

type ApprovalItem = z.infer<typeof ReservationApprovalItemSchema>;
type Decision = 'approve' | 'reject';

export function ApprovalsPage() {
  const { user, hasRole } = useAuth();
  if (!user || !hasRole('SPACE_MANAGER')) {
    return <ErrorState error={new ApiError(403, 'Nemáte oprávnění schvalovat rezervace.')} />;
  }
  return <ApprovalQueue key={user.id + ':' + user.role} userId={user.id} role={user.role} />;
}

function ApprovalQueue({ userId, role }: { userId: string; role: string }) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string>();
  const [notice, setNotice] = useState('');
  const queueKey = ['approval-queue', userId, role] as const;
  const queue = useQuery({
    queryKey: queueKey,
    queryFn: async () =>
      ReservationApprovalItemSchema.array().parse(await api.get('/reservations/approval-queue')),
    retry: false,
  });
  const rooms = useQuery({
    queryKey: ['rooms', 'all'],
    queryFn: async () => RoomSchema.array().parse(await api.get('/rooms')),
    enabled: !!queue.data?.length,
  });
  const roomNames = new Map(rooms.data?.map((room) => [room.id, `${room.buildingCode} / ${room.code}`]));

  function complete(item: ApprovalItem, decision: Decision) {
    setNotice(decision === 'approve' ? 'Rezervace byla schválena.' : 'Rezervace byla zamítnuta.');
    setSelectedId((id) => (id === item.id ? undefined : id));
    queryClient.setQueryData<ApprovalItem[]>(queueKey, (previous) =>
      previous?.filter((row) => row.id !== item.id),
    );
    for (const queryKey of [queueKey, ['calendar'], ['occupancy', item.roomId], ['events'], ['dashboard']]) {
      void queryClient.invalidateQueries({ queryKey });
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title="Schvalování rezervací"
        description="Tady čekají žádosti o místnosti se schvalováním. U ostatních místností systém potvrzuje rezervaci po kontrole dostupnosti."
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          disabled={queue.isFetching}
          onClick={() => void queue.refetch()}
        >
          Obnovit frontu
        </Button>
        <p role="status" className="text-sm text-emerald-800">
          {notice}
        </p>
      </div>
      {queue.isPending && <LoadingState label="Načítám čekající rezervace…" />}
      {queue.isError && <ErrorState error={queue.error} onRetry={() => void queue.refetch()} />}
      {queue.isSuccess && queue.data.length === 0 && (
        <EmptyState title="Žádné rezervace nečekají na rozhodnutí" />
      )}
      {queue.isSuccess && queue.data.length > 0 && (
        <ul className="space-y-3">
          {queue.data.map((item) => {
            const selected = selectedId === item.id;
            return (
              <li key={item.id}>
                <Card>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="font-semibold">
                        <Link
                          className="text-brand-700 underline"
                          to={`/rooms/${encodeURIComponent(item.roomId)}`}
                        >
                          {roomNames.get(item.roomId) ?? 'Detail místnosti'}
                        </Link>
                      </h2>
                      <p className="mt-1 text-sm text-slate-700">
                        {formatPrague(item.startsAt)} – {formatPrague(item.endsAt)}
                      </p>
                      <p className="text-sm text-slate-600">
                        Požadovaná kapacita {item.requiredCapacity} míst
                      </p>
                    </div>
                    {!selected && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setNotice('');
                          setSelectedId(item.id);
                        }}
                      >
                        Posoudit žádost
                      </Button>
                    )}
                  </div>
                  {selected && (
                    <DecisionForm
                      item={item}
                      onComplete={complete}
                      onClose={() => setSelectedId(undefined)}
                    />
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function DecisionForm({
  item,
  onComplete,
  onClose,
}: {
  item: ApprovalItem;
  onComplete: (item: ApprovalItem, decision: Decision) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const decision = useMutation({
    mutationFn: async (action: Decision) => {
      const token = tokenStorage.get();
      const body = DecideReservationSchema.parse({ reason: reason.trim() || undefined, expectedSlot: item });
      const response = ReservationSchema.parse(
        await api.post(`/reservations/${encodeURIComponent(item.id)}/${action}`, body),
      );
      if (response.id !== item.id || response.status !== (action === 'approve' ? 'CONFIRMED' : 'REJECTED'))
        throw new Error('Server nepotvrdil rozhodnutí. Obnovte frontu a zkontrolujte stav.');
      return token;
    },
    onSuccess: (token, action) => {
      if (tokenStorage.get() === token) onComplete(item, action);
    },
  });
  const error = decision.error;
  const details = ConflictCheckResultSchema.safeParse(error instanceof ApiError ? error.details : undefined);
  return (
    <div className="mt-4 space-y-3 border-t border-slate-200 pt-4">
      <p className="text-sm text-slate-600">
        Při schválení znovu ověříme kapacitu, rozvrh, rezervace i blokace.
      </p>
      {item.canApprove === false && (
        <p className="text-sm text-slate-700">Vlastní žádost musí schválit jiný správce.</p>
      )}
      <label className="block text-sm font-medium">
        Důvod rozhodnutí
        <textarea
          autoComplete="off"
          spellCheck={false}
          value={reason}
          rows={2}
          maxLength={1000}
          disabled={decision.isPending}
          onChange={(event) => setReason(event.target.value)}
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
      </label>
      <p className="text-xs text-slate-600">Při zamítnutí vyplňte důvod.</p>
      {error && (
        <div role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">
          <p>{error.message}</p>
          {details.success && details.data.conflicts.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {details.data.conflicts.map((conflict, index) => (
                <li key={`${conflict.kind}-${index}`}>
                  {conflict.message}
                  {conflict.startsAt && conflict.endsAt && (
                    <>
                      {' '}
                      · {formatPrague(conflict.startsAt)} – {formatPrague(conflict.endsAt)}
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={decision.isPending || item.canApprove === false}
          onClick={() => decision.mutate('approve')}
        >
          Schválit
        </Button>
        <Button
          type="button"
          variant="destructive"
          disabled={decision.isPending || !reason.trim()}
          onClick={() => decision.mutate('reject')}
        >
          Zamítnout
        </Button>
        <Button type="button" variant="ghost" disabled={decision.isPending} onClick={onClose}>
          Zavřít
        </Button>
      </div>
    </div>
  );
}
