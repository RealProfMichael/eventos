import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AiActionSchema, type AiAction } from '@eventos/shared';
import { Link } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

const resultSchema = z.object({ eventId: z.string() });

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
      }
    },
  });
  const action = update.data ?? proposal;
  if (action.operation.kind !== 'CREATE_EVENT') return null;
  const input = action.operation.input;
  const result = resultSchema.safeParse(action.result);
  return (
    <div className="space-y-2 rounded-lg border border-brand-200 bg-white p-3">
      <p className="font-semibold">Návrh konceptu: {input.title}</p>
      <p>{input.expectedAttendees} účastníků · Bez termínu a bez rezervace</p>
      {input.description && <p className="break-words">{input.description}</p>}
      {action.status === 'PROPOSED' && (
        <>
          <p className="text-slate-600">Potvrzením uložíte koncept. Akce se nezveřejní.</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={update.isPending} onClick={() => update.mutate('confirm')}>
              Potvrdit koncept
            </Button>
            <Button variant="outline" disabled={update.isPending} onClick={() => update.mutate('cancel')}>
              Zrušit návrh
            </Button>
          </div>
        </>
      )}
      {action.status === 'EXECUTED' && result.success && (
        <Link className="text-brand-700 underline" to={`/events/${result.data.eventId}`}>
          Koncept byl vytvořen
        </Link>
      )}
      {action.status === 'CANCELLED' && <p role="status">Návrh byl zrušen.</p>}
      {action.status === 'EXPIRED' && <p role="status">Platnost návrhu vypršela. Požádejte o nový.</p>}
      {action.status === 'FAILED' && <p role="alert">Návrh se nepodařilo provést.</p>}
      {update.isError && <p role="alert">{update.error.message}</p>}
    </div>
  );
}
