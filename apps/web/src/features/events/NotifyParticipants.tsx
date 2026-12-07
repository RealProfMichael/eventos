import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { notificationsApi } from '@/lib/notifications';

export function NotifyParticipants({ eventId }: { eventId: string }) {
  const cache = useQueryClient();
  const [message, setMessage] = useState('');
  const request = useRef<{ key: string; message: string } | undefined>(undefined);
  const send = useMutation({
    mutationFn: ({ key, message }: { key: string; message: string }) =>
      notificationsApi.notify(eventId, message, key),
    onSuccess: async () => {
      request.current = undefined;
      setMessage('');
      await cache.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = message.trim();
    if (!value || send.isPending) return;
    if (request.current?.message !== value) request.current = { message: value, key: crypto.randomUUID() };
    send.mutate(request.current);
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold">Napsat přihlášeným účastníkům</h2>
      <form onSubmit={submit} className="mt-3 space-y-3">
        <label className="block text-sm">
          Text zprávy
          <textarea
            autoComplete="off"
            spellCheck={false}
            value={message}
            onChange={(event) => setMessage(event.currentTarget.value)}
            disabled={send.isPending}
            maxLength={2000}
            rows={3}
            required
            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2"
          />
        </label>
        <Button type="submit" variant="outline" disabled={send.isPending || !message.trim()}>
          Odeslat účastníkům
        </Button>
        {send.isError && (
          <p role="alert" className="text-sm text-rose-800">
            {send.error.message}
          </p>
        )}
        {send.isSuccess && (
          <p role="status" className="text-sm text-emerald-800">
            {send.data.recipientCount
              ? `Zpráva byla uložena do notifikací. Počet příjemců: ${send.data.recipientCount}.`
              : 'Akce nemá žádné příjemce zprávy.'}
          </p>
        )}
      </form>
    </Card>
  );
}
