import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AiActionSchema, AiConfirmableOperationSchema, formatPrague, type AiAction } from '@eventos/shared';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

const resultSchema = z.object({
  eventId: z.string(),
  reservationStatus: z.enum(['PENDING', 'CONFIRMED']).optional(),
});

export function DraftProposalCard({ proposal }: { proposal: AiAction }) {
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
      }
    },
  });
  const action = update.data ?? proposal;
  const parsedOperation = AiConfirmableOperationSchema.safeParse(action.operation);
  if (!parsedOperation.success)
    return <p role="status">Tento typ návrhu zatím nelze potvrdit. Žádná změna nebyla provedena.</p>;
  const operation = parsedOperation.data;
  const booking = operation.kind === 'PLAN_RESERVATION' ? operation : null;
  const result = resultSchema.safeParse(action.result);
  return (
    <div className="space-y-2 rounded-lg border border-brand-200 bg-white p-3">
      {operation.kind === 'CREATE_EVENT' ? (
        <>
          <p className="font-semibold">Návrh konceptu: {operation.input.title}</p>
          <p>{operation.input.expectedAttendees} účastníků · Bez termínu a bez rezervace</p>
          {operation.input.description && <p className="break-words">{operation.input.description}</p>}
        </>
      ) : (
        <>
          <p className="font-semibold">Návrh rezervace: {operation.eventLabel}</p>
          <p>
            {operation.roomLabel} · {operation.slot.expectedAttendees} účastníků
          </p>
          <p>
            {formatPrague(operation.slot.startsAt)} –{' '}
            {formatPrague(operation.slot.endsAt, { timeStyle: 'short' })}
          </p>
          <p>
            {operation.requiresApproval
              ? 'Po uložení čeká na schválení správce prostoru.'
              : 'Po kontrole se rezervace potvrdí automaticky.'}
          </p>
        </>
      )}
      {action.status === 'PROPOSED' && (
        <>
          <p className="text-slate-600">
            {booking
              ? 'Potvrzením se dostupnost znovu ověří a rezervace uloží.'
              : 'Potvrzením uložíte koncept. Akce se nezveřejní.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={update.isPending} onClick={() => update.mutate('confirm')}>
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
