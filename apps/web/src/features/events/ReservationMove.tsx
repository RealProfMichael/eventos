import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ConflictCheckResultSchema,
  ReservationAlternativeSchema,
  ReservationSchema,
  TimeRangeSchema,
  formatPrague,
  parsePragueInput,
  toPragueInput,
  type EventDetail,
  type Reservation,
  type ReservationAlternative,
  type Room,
} from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';

const alternativesSchema = ReservationAlternativeSchema.array();
const moveConflictSchema = ConflictCheckResultSchema.extend({ alternatives: alternativesSchema });

export function ReservationMove({
  reservation,
  event,
  rooms,
  account,
}: {
  reservation: Reservation;
  event: EventDetail;
  rooms: Room[];
  account: string;
}) {
  const cache = useQueryClient();
  const path = `/reservations/${encodeURIComponent(reservation.id)}`;
  const [open, setOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<ReservationAlternative>();
  const alternativesKey = ['reservation-alternatives', account, reservation.id] as const;
  const alternatives = useQuery({
    queryKey: alternativesKey,
    queryFn: async () => alternativesSchema.parse(await api.get(`${path}/alternatives`)),
    enabled: open,
    retry: false,
  });
  const currentCheck = useQuery({
    queryKey: [
      'reservation-check',
      account,
      reservation.id,
      reservation.roomId,
      reservation.startsAt,
      reservation.endsAt,
    ],
    queryFn: async () =>
      ConflictCheckResultSchema.parse(
        await api.post('/availability/check', {
          roomId: reservation.roomId,
          startsAt: reservation.startsAt,
          endsAt: reservation.endsAt,
          ignoreReservationId: reservation.id,
        }),
      ),
    retry: false,
  });
  const save = useMutation({
    mutationFn: async ({ room, startsAt, endsAt }: ReservationAlternative) =>
      ReservationSchema.parse(
        await api.patch(path, {
          roomId: room.id,
          startsAt,
          endsAt,
          expectedSlot: {
            roomId: reservation.roomId,
            startsAt: reservation.startsAt,
            endsAt: reservation.endsAt,
          },
        }),
      ),
    onSuccess: async (saved) => {
      setSelected(undefined);
      setOpen(false);
      setNotice(
        saved.status === 'PENDING'
          ? 'Rezervace byla přesunuta a čeká na schválení správce. Přihlášky účastníků zůstaly zachovány.'
          : 'Rezervace byla přesunuta. Přihlášky účastníků zůstaly zachovány.',
      );
      await Promise.all(
        [
          ['events'],
          ['calendar'],
          ['dashboard'],
          ['audit'],
          ['notifications'],
          ['approval-queue'],
          ['occupancy'],
          ['reservation-check'],
          alternativesKey,
        ].map((queryKey) => cache.invalidateQueries({ queryKey })),
      );
    },
    onError: (error) => {
      const conflict = error instanceof ApiError && moveConflictSchema.safeParse(error.details);
      if (conflict && conflict.success) cache.setQueryData(alternativesKey, conflict.data.alternatives);
      else {
        void alternatives.refetch();
        void cache.invalidateQueries({ queryKey: ['events', 'detail'] });
      }
      setSelected(undefined);
    },
  });
  const failure = save.error instanceof ApiError && moveConflictSchema.safeParse(save.error.details);
  const conflicts = currentCheck.data?.conflicts.filter((item) => item.kind !== 'UNVERIFIED_SCHEDULE') ?? [];
  const unverified = currentCheck.data?.conflicts.some((item) => item.kind === 'UNVERIFIED_SCHEDULE');

  function reviewManually(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    setFormError('');
    save.reset();
    const data = new FormData(submission.currentTarget);
    const room = rooms.find((item) => item.id === data.get('room'));
    if (!room) return setFormError('Vyberte cílovou místnost.');
    try {
      // Pole zobrazuje minuty, při změně jen místnosti zachováme celý původní čas.
      const readTime = (field: string, original: string) => {
        const value = String(data.get(field));
        return value === toPragueInput(original) ? original : parsePragueInput(value);
      };
      const term = TimeRangeSchema.safeParse({
        startsAt: readTime('from', reservation.startsAt),
        endsAt: readTime('to', reservation.endsAt),
      });
      if (!term.success) return setFormError('Konec musí být po začátku.');
      if (Date.parse(term.data.startsAt) <= Date.now())
        return setFormError('Nový termín musí být v budoucnosti.');
      if (
        room.id === reservation.roomId &&
        term.data.startsAt === reservation.startsAt &&
        term.data.endsAt === reservation.endsAt
      )
        return setFormError('Vyberte jiný termín nebo jinou místnost.');
      setSelected({ room, ...term.data, reasons: [] });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Zadejte platný čas.');
    }
  }

  return (
    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
      {conflicts.length > 0 && (
        <div role="status" className="text-sm text-rose-800">
          <strong>Vyžaduje změnu</strong>
          <ul>
            {[...new Set(conflicts.map((item) => item.message))].map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      )}
      {unverified && <p className="text-sm text-amber-800">Dostupnost původního termínu teď nelze ověřit.</p>}
      {currentCheck.isError && (
        <p className="text-sm text-amber-800">Kontrolu původního termínu se nepodařilo načíst.</p>
      )}
      {notice && (
        <p role="status" className="text-sm text-emerald-800">
          {notice}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        aria-expanded={open}
        disabled={save.isPending}
        onClick={() => {
          setOpen(!open);
          setSelected(undefined);
          setNotice('');
          setFormError('');
          save.reset();
        }}
      >
        {open ? 'Skrýt přesun' : 'Přesunout rezervaci'}
      </Button>
      {open && (
        <div className="space-y-4">
          {save.isError && (
            <div role="alert" className="text-sm text-rose-800">
              <p>{save.error.message}</p>
              {failure && failure.success && (
                <ul>
                  {failure.data.conflicts.map((item, index) => (
                    <li key={index}>{item.message}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {selected ? (
            <section aria-label="Potvrzení přesunu" className="space-y-2 rounded-lg bg-slate-50 p-3">
              <h3 className="font-semibold">Potvrzení přesunu</h3>
              <p>
                {selected.room.buildingCode} / {selected.room.code} · {selected.room.capacity} míst
              </p>
              <p>
                {formatPrague(selected.startsAt)} až {formatPrague(selected.endsAt)}
              </p>
              <p>
                Přihlášení: {event.registeredCount} · Čekající: {event.waitlistedCount}
              </p>
              <p>
                {selected.room.requiresApproval
                  ? 'Rezervace bude čekat na schválení. Přihlašování se uzavře.'
                  : 'Dostupnost se ověří při potvrzení.'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={save.isPending}
                  onClick={() => setSelected(undefined)}
                >
                  Zpět
                </Button>
                <Button type="button" disabled={save.isPending} onClick={() => save.mutate(selected)}>
                  Potvrdit přesun
                </Button>
              </div>
            </section>
          ) : (
            <>
              <section aria-label="Ověřené alternativy" className="space-y-2">
                <h3 className="font-semibold">Ověřené alternativy</h3>
                {alternatives.isPending && <p role="status">Hledám volné termíny…</p>}
                {alternatives.isError && <p role="alert">Alternativy se nepodařilo načíst.</p>}
                {alternatives.data?.length === 0 && (
                  <p>
                    V původním čase a v následujících sedmi dnech se ověřená alternativa nenašla. Zadejte
                    vlastní termín.
                  </p>
                )}
                <ul className="space-y-2">
                  {alternatives.data?.map((option) => (
                    <li
                      key={`${option.room.id}:${option.startsAt}`}
                      className="space-y-1 rounded-lg bg-slate-50 p-3 text-sm"
                    >
                      <p className="font-medium">
                        {option.room.buildingCode} / {option.room.code} · {formatPrague(option.startsAt)} až{' '}
                        {formatPrague(option.endsAt)}
                      </p>
                      <p>{option.reasons.join(' ')}</p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          save.reset();
                          setSelected(option);
                        }}
                      >
                        Vybrat termín
                      </Button>
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  variant="outline"
                  disabled={alternatives.isFetching}
                  onClick={() => void alternatives.refetch()}
                >
                  Obnovit alternativy
                </Button>
              </section>
              <form className="space-y-2" onSubmit={reviewManually}>
                <h3 className="font-semibold">Vlastní termín nebo místnost</h3>
                <label className="block text-sm">
                  Cílová místnost
                  <select
                    name="room"
                    defaultValue={reservation.roomId}
                    required
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2"
                  >
                    <option value="">Vyberte místnost</option>
                    {rooms
                      .filter((room) => room.isActive)
                      .map((room) => (
                        <option key={room.id} value={room.id}>
                          {room.buildingCode} / {room.code} · {room.capacity} míst
                        </option>
                      ))}
                  </select>
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="block text-sm">
                    Začátek
                    <Input
                      name="from"
                      type="datetime-local"

                      defaultValue={toPragueInput(reservation.startsAt)}
                      required
                    />
                  </label>
                  <label className="block text-sm">
                    Konec
                    <Input
                      name="to"
                      type="datetime-local"

                      defaultValue={toPragueInput(reservation.endsAt)}
                      required
                    />
                  </label>
                </div>
                {formError && (
                  <p role="alert" className="text-sm text-rose-800">
                    {formError}
                  </p>
                )}
                <Button type="submit" variant="outline" disabled={!rooms.length}>
                  Zkontrolovat zadání
                </Button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}
