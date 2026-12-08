import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AiActionSchema,
  AiConfirmableOperationSchema,
  EventDetailSchema,
  RoomSchema,
  formatPrague,
  type AiAction,
} from '@eventos/shared';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';
import { usersApi } from '@/lib/users';

const resultSchema = z.object({
  eventId: z.string(),
  reservationStatus: z.enum(['PENDING', 'CONFIRMED']).optional(),
});

export function DraftProposalCard({ proposal, account }: { proposal: AiAction; account: string }) {
  const queryClient = useQueryClient();
  const update = useMutation({
    mutationFn: async (decision: 'confirm' | 'cancel') =>
      AiActionSchema.parse(await api.post(`/ai/actions/${encodeURIComponent(proposal.id)}/${decision}`)),
    onSuccess: (result) => {
      if (result.status === 'EXECUTED') {
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        void queryClient.invalidateQueries({ queryKey: ['events'] });
        void queryClient.invalidateQueries({ queryKey: ['audit'] });
        void queryClient.invalidateQueries({ queryKey: ['calendar'] });
        void queryClient.invalidateQueries({ queryKey: ['rooms'] });
        void queryClient.invalidateQueries({ queryKey: ['reservations'] });
        void queryClient.invalidateQueries({ queryKey: ['occupancy'] });
        void queryClient.invalidateQueries({ queryKey: ['availability'] });
      }
    },
  });
  const action = update.data ?? proposal;
  const rawReservation = action.operation.kind === 'CREATE_RESERVATION' ? action.operation : null;
  const preview = useQuery({
    queryKey: ['ai-reservation-preview', action.id],
    enabled: !!rawReservation && action.status === 'PROPOSED',
    retry: false,
    queryFn: async () => {
      if (!rawReservation) throw new Error('Chybí návrh rezervace.');
      const [event, room] = await Promise.all([
        api
          .get(`/events/${encodeURIComponent(rawReservation.input.eventId)}`)
          .then((data) => EventDetailSchema.parse(data)),
        api
          .get(`/rooms/${encodeURIComponent(rawReservation.input.roomId)}`)
          .then((data) => RoomSchema.parse(data)),
      ]);
      return { event, room };
    },
  });
  const parsedOperation = AiConfirmableOperationSchema.safeParse(action.operation);
  const parsed = parsedOperation.data;
  const eventInput =
    parsed?.kind === 'CREATE_EVENT'
      ? parsed.input
      : parsed?.kind === 'PLAN_RESERVATION' && parsed.target.type === 'new'
        ? parsed.target.event
        : undefined;
  const groupId = eventInput?.audienceGroupId;
  const groups = useQuery({
    queryKey: ['event-groups', account],
    queryFn: usersApi.eventGroups,
    enabled: !!groupId,
  });
  const group = groups.data?.find(({ id }) => id === groupId);
  if (!parsedOperation.success)
    return <p role="status">Tento typ návrhu zatím nelze potvrdit. Žádná změna nebyla provedena.</p>;
  const operation = parsedOperation.data;
  const booking =
    operation.kind === 'PLAN_RESERVATION'
      ? operation
      : operation.kind === 'CREATE_RESERVATION'
        ? {
            eventLabel: preview.data?.event.title,
            roomLabel: preview.data
              ? `${preview.data.room.buildingCode} / ${preview.data.room.code}`
              : undefined,
            slot: { ...operation.input, expectedAttendees: preview.data?.event.expectedAttendees },
            requiresApproval: preview.data?.room.requiresApproval,
          }
        : null;
  const previewReady = !rawReservation || preview.isSuccess;
  const result = resultSchema.safeParse(action.result);
  return (
    <div className="space-y-2 rounded-lg border border-brand-200 bg-white p-3">
      {operation.kind === 'CREATE_EVENT' ? (
        <>
          <p className="font-semibold">Návrh konceptu: {operation.input.title}</p>
          <p>{operation.input.expectedAttendees} účastníků · Bez termínu a bez rezervace</p>
          {operation.input.description && <p className="break-words">{operation.input.description}</p>}
        </>
      ) : booking ? (
        <>
          <p className="font-semibold">
            Návrh rezervace{booking?.eventLabel ? `: ${booking.eventLabel}` : ''}
          </p>
          {booking?.roomLabel && (
            <p>
              {booking.roomLabel} · {booking.slot.expectedAttendees} účastníků
            </p>
          )}
          <p>
            {formatPrague(booking.slot.startsAt)} – {formatPrague(booking.slot.endsAt)}
          </p>
          {booking?.requiresApproval !== undefined && (
            <p>
              {booking.requiresApproval
                ? 'Po uložení čeká na schválení správce prostoru.'
                : 'Po kontrole se rezervace potvrdí automaticky.'}
            </p>
          )}
          {operation.kind === 'CREATE_RESERVATION' && operation.input.note && (
            <p className="whitespace-pre-wrap break-words">Poznámka: {operation.input.note}</p>
          )}
        </>
      ) : null}
      {groupId && <p>Viditelnost: {group ? `jen skupina ${group.name}` : 'jen vybraná skupina'}</p>}
      {action.status === 'PROPOSED' && (
        <>
          {rawReservation && preview.isPending && <p role="status">Načítám souhrn akce a místnosti…</p>}
          {rawReservation && preview.isError && (
            <div role="alert">
              <p>Souhrn rezervace se nepodařilo načíst. Bez něj nelze návrh potvrdit.</p>
              <Button variant="outline" disabled={preview.isFetching} onClick={() => void preview.refetch()}>
                Načíst souhrn znovu
              </Button>
            </div>
          )}
          <p className="text-slate-600">
            {booking
              ? 'Potvrzením se dostupnost znovu ověří a rezervace uloží.'
              : 'Potvrzením uložíte koncept. Akce se nezveřejní.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={update.isPending || !previewReady} onClick={() => update.mutate('confirm')}>
              {booking ? 'Potvrdit rezervaci' : 'Potvrdit koncept'}
            </Button>
            <Button variant="outline" disabled={update.isPending} onClick={() => update.mutate('cancel')}>
              Zrušit návrh
            </Button>
          </div>
        </>
      )}
      {action.status === 'EXECUTED' && result.success && (
        <Link className="text-brand-700 underline" to={`/events/${result.data.eventId}`}>
          {result.data.reservationStatus === 'PENDING'
            ? 'Rezervace čeká na schválení'
            : result.data.reservationStatus === 'CONFIRMED'
              ? 'Rezervace potvrzena · otevřít akci'
              : 'Koncept byl vytvořen'}
        </Link>
      )}
      {action.status === 'CANCELLED' && <p role="status">Návrh byl zrušen.</p>}
      {action.status === 'EXPIRED' && <p role="status">Platnost návrhu vypršela. Požádejte o nový.</p>}
      {action.status === 'FAILED' && <p role="alert">Návrh se nepodařilo provést.</p>}
      {update.isError && <p role="alert">{update.error.message}</p>}
    </div>
  );
}
