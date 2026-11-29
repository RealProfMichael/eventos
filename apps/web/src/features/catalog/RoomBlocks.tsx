import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CreateRoomBlockResultSchema,
  CreateRoomBlockSchema,
  RoomBlockSchema,
  formatPrague,
  parsePragueInput,
  type CreateRoomBlock,
  type Room,
} from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Card, Input } from '@/components/ui/primitives';
import { api } from '@/lib/api';

export function RoomBlocks({ room, date }: { room: Room; date: string }) {
  const cache = useQueryClient();
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string>();
  const queryKey = ['room-blocks', room.id] as const;
  const blocks = useQuery({
    queryKey,
    queryFn: async () => RoomBlockSchema.array().parse(await api.get('/room-blocks', { roomId: room.id })),
    retry: false,
  });
  const refresh = () =>
    Promise.all(
      [
        queryKey,
        ['occupancy', room.id],
        ['events'],
        ['dashboard'],
        ['calendar'],
        ['reservation-check'],
        ['reservation-alternatives'],
      ].map((key) => cache.invalidateQueries({ queryKey: key })),
    );
  const createBlock = useMutation({
    mutationFn: async (body: CreateRoomBlock) =>
      CreateRoomBlockResultSchema.parse(await api.post('/room-blocks', body)),
    onSuccess: ({ affectedReservationIds }) => {
      setNotice(`Blokace byla vytvořena. Dotčené rezervace: ${affectedReservationIds.length}.`);
      return refresh();
    },
  });
  const removeBlock = useMutation({
    mutationFn: (id: string) => api.delete(`/room-blocks/${encodeURIComponent(id)}`),
    onSuccess: () => {
      setConfirmDelete(undefined);
      setNotice('Blokace byla odstraněna. Přihlašování na dotčené akce zůstalo zavřené.');
      return refresh();
    },
  });
  const busy = createBlock.isPending || removeBlock.isPending;
  const current = blocks.data?.filter((item) => Date.parse(item.endsAt) > Date.now());

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError('');
    setNotice('');
    removeBlock.reset();
    createBlock.reset();
    const form = new FormData(event.currentTarget);
    try {
      const body = CreateRoomBlockSchema.safeParse({
        roomId: room.id,
        startsAt: parsePragueInput(String(form.get('from'))),
        endsAt: parsePragueInput(String(form.get('to'))),
        reason: String(form.get('reason')).trim(),
      });
      if (!body.success)
        return setFormError('Zkontrolujte pořadí termínů a uveďte důvod o délce alespoň tří znaků.');
      if (Date.parse(body.data.endsAt) <= Date.now())
        return setFormError('Konec blokace musí být v budoucnosti.');
      createBlock.mutate(body.data);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Zkontrolujte zadaný termín.');
    }
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold">Provozní blokace místnosti</h2>
      {room.isActive && (
        <>
          <p className="mt-1 text-sm text-slate-600">
            Blokace uzavře přihlašování na dotčené akce a zabrání novým rezervacím v daném čase.
          </p>
          <form key={date} onSubmit={submit} className="mt-4 space-y-3">
            <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                Začátek · Praha
                <Input name="from" type="datetime-local" defaultValue={`${date}T13:00`} required />
              </label>
              <label className="block text-sm">
                Konec · Praha
                <Input name="to" type="datetime-local" defaultValue={`${date}T14:00`} required />
              </label>
              <label className="block text-sm sm:col-span-2">
                Důvod blokace
                <Input name="reason" minLength={3} maxLength={500} required />
              </label>
            </fieldset>
            <Button type="submit" disabled={busy}>
              Zablokovat místnost
            </Button>
          </form>
        </>
      )}
      {(formError || createBlock.isError || removeBlock.isError) && (
        <p role="alert" className="mt-3 text-sm text-rose-800">
          {formError || createBlock.error?.message || removeBlock.error?.message}
        </p>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm text-emerald-800">
          {notice}
        </p>
      )}
      {blocks.isPending && (
        <p role="status" className="mt-4 text-sm">
          Načítám blokace…
        </p>
      )}
      {blocks.isError && (
        <Button className="mt-4" variant="outline" onClick={() => void blocks.refetch()}>
          Obnovit seznam blokací
        </Button>
      )}
      {current?.length === 0 && (
        <p className="mt-4 text-sm text-slate-600">
          Místnost nemá žádnou probíhající ani plánovanou blokaci.
        </p>
      )}
      <ul className="mt-4 space-y-3">
        {current?.map((item) => (
          <li key={item.id} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
            <p className="break-words font-medium">{item.reason}</p>
            <p>
              {formatPrague(item.startsAt)} až {formatPrague(item.endsAt)} · Praha
            </p>
            {confirmDelete === item.id ? (
              <div className="space-y-2">
                <p>Odstranit tuto blokaci?</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={busy} onClick={() => setConfirmDelete(undefined)}>
                    Ponechat blokaci
                  </Button>
                  <Button disabled={busy} onClick={() => removeBlock.mutate(item.id)}>
                    Potvrdit odstranění
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setConfirmDelete(item.id);
                  setNotice('');
                }}
              >
                Odstranit blokaci
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
