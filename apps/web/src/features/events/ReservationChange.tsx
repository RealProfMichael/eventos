import {
  formatPrague,
  parsePragueInput,
  toPragueInput,
  ReservationAlternativeSchema,
  ReservationChangeConflictSchema,
  ReservationSchema,
  RoomSchema,
  type Reservation,
  type Room,
} from '@eventos/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/primitives';
import { api, ApiError } from '@/lib/api';

/** Změnit lze jen čekající nebo potvrzenou rezervaci, která ještě nezačala (stejně jako API B-21). */
export function canChangeReservation(
  reservation: Pick<Reservation, 'status' | 'startsAt'>,
  now = Date.now(),
) {
  return (
    (reservation.status === 'PENDING' || reservation.status === 'CONFIRMED') &&
    Date.parse(reservation.startsAt) > now
  );
}

/** Rezervace akce mění vlastník s organizační rolí nebo admin (stejně jako canManageEvent v API). */
export function canManageEventReservations(
  user: { id: string; role: string } | null | undefined,
  event: { organizerId: string; status: string },
) {
  if (!user || event.status === 'CANCELLED' || event.status === 'COMPLETED') return false;
  return (
    user.role === 'ADMIN' ||
    ((user.role === 'ORGANIZER' || user.role === 'SPACE_MANAGER') && user.id === event.organizerId)
  );
}

interface Proposal {
  room: Room | undefined;
  roomId: string;
  startsAt: string;
  endsAt: string;
}

const roomLabel = (room: Room | undefined, fallback = 'Místnost') =>
  room ? `${room.buildingCode} / ${room.code}` : fallback;
const interval = (startsAt: string, endsAt: string) =>
  `${formatPrague(startsAt)} – ${formatPrague(endsAt, { timeStyle: 'short' })}`;

/** Důvody konfliktu z API s časem kolize; stejné řádky (např. více hodin výuky) se nezopakují. */
function conflictMessages(error: unknown): string[] {
  if (!(error instanceof ApiError)) return [];
  const details = error.details as
    { conflicts?: { message: string; startsAt?: string; endsAt?: string }[] } | undefined;
  const lines = (details?.conflicts ?? []).map((conflict) =>
    conflict.startsAt && conflict.endsAt
      ? `${conflict.message} (${interval(conflict.startsAt, conflict.endsAt)})`
      : conflict.message,
  );
  return [...new Set(lines)];
}

/**
 * UC5 – změna rezervace: navržené alternativy (GET /reservations/:id/alternatives) nebo vlastní
 * místnost a čas, potvrzení se shrnutím a PATCH /reservations/:id. API vše znovu ověří.
 */
export function ReservationChange({
  reservation,
  rooms,
  minCapacity = 1,
  impact,
  onChanged,
}: {
  reservation: Reservation;
  /** Seznam místností, pokud ho stránka už má; jinak se načte až po otevření dialogu. */
  rooms?: Room[];
  /** Potřebná kapacita akce; výběr vlastní místnosti pak nabízí jen místnosti, které ji pojmou. */
  minCapacity?: number;
  /** Dopad na účastníky pro souhrn (UC5 krok 4): počty REGISTERED a WAITLISTED z detailu akce. */
  impact?: { registered: number; waitlisted: number };
  onChanged?: (reservation: Reservation) => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  /** Po 409 s novou nabídkou (UC5 6a): proč se vybraný termín nepodařilo uložit. */
  const [staleReasons, setStaleReasons] = useState<string[] | null>(null);

  const roomList = useQuery({
    queryKey: ['rooms', 'all'],
    queryFn: async () => RoomSchema.array().parse(await api.get('/rooms')),
    enabled: open && !rooms,
  });
  const allRooms = rooms ?? roomList.data ?? [];
  const current = allRooms.find((room) => room.id === reservation.roomId);
  const roomChoices = allRooms
    .filter((room) => room.id === reservation.roomId || (room.isActive && room.capacity >= minCapacity))
    .sort(
      (a, b) =>
        a.buildingCode.localeCompare(b.buildingCode, 'cs') ||
        a.code.localeCompare(b.code, 'cs', { numeric: true }),
    );

  const alternativesKey = [
    'reservations',
    reservation.id,
    'alternatives',
    reservation.roomId,
    reservation.startsAt,
  ];
  const alternatives = useQuery({
    queryKey: alternativesKey,
    queryFn: async () =>
      ReservationAlternativeSchema.array().parse(
        await api.get(`/reservations/${reservation.id}/alternatives`),
      ),
    enabled: open,
    retry: false,
  });

  const change = useMutation({
    mutationFn: async (next: Proposal) => {
      const body: Record<string, string> = {};
      if (next.roomId !== reservation.roomId) body.roomId = next.roomId;
      if (next.startsAt !== reservation.startsAt) body.startsAt = next.startsAt;
      if (next.endsAt !== reservation.endsAt) body.endsAt = next.endsAt;
      return ReservationSchema.parse(await api.patch(`/reservations/${reservation.id}`, body));
    },
    onSuccess: async (saved) => {
      await Promise.all(
        ['events', 'reservations', 'calendar', 'dashboard'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
      setOpen(false);
      setProposal(null);
      onChanged?.(saved);
    },
    onError: (error) => {
      // UC5 6a: cíl mezitím někdo obsadil → API vrátí důvody a novou ověřenou nabídku. Vrátíme se k výběru.
      if (!(error instanceof ApiError) || error.status !== 409) return;
      const fresh = ReservationChangeConflictSchema.safeParse(error.details);
      if (!fresh.success) return;
      queryClient.setQueryData(alternativesKey, fresh.data.alternatives);
      setStaleReasons(conflictMessages(error));
      setProposal(null);
    },
  });

  function reset(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      setProposal(null);
      setFormError(null);
      setStaleReasons(null);
      change.reset();
    }
  }

  function choose(next: Proposal) {
    change.reset();
    setFormError(null);
    setStaleReasons(null);
    setProposal(next);
  }

  function submitCustom(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      // Nezměněné pole zachová přesný uložený čas (formulář pracuje jen na minuty).
      const exact = (value: string, original: string) =>
        value === toPragueInput(original) ? original : parsePragueInput(value);
      const startsAt = exact(String(form.get('from')), reservation.startsAt);
      const endsAt = exact(String(form.get('to')), reservation.endsAt);
      if (Date.parse(endsAt) <= Date.parse(startsAt)) throw new Error('Začátek musí být před koncem.');
      const roomId = String(form.get('room'));
      if (roomId === reservation.roomId && startsAt === reservation.startsAt && endsAt === reservation.endsAt)
        throw new Error('Zvolte jinou místnost nebo jiný čas.');
      choose({ room: allRooms.find((room) => room.id === roomId), roomId, startsAt, endsAt });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Neplatný termín.');
    }
  }

  const conflicts = conflictMessages(change.error);
  const sameRoom = (alternatives.data ?? []).filter((item) => item.room.id === reservation.roomId);
  const otherRooms = (alternatives.data ?? []).filter((item) => item.room.id !== reservation.roomId);

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          Změnit termín nebo místnost
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Změna rezervace</DialogTitle>
          <DialogDescription>
            Nyní: {roomLabel(current, 'původní místnost')},{' '}
            {interval(reservation.startsAt, reservation.endsAt)} (časy pro Prahu).
          </DialogDescription>
        </DialogHeader>

        {proposal ? (
          <section aria-labelledby="change-summary" className="space-y-3">
            <h3 id="change-summary" className="font-medium">
              Potvrďte změnu
            </h3>
            <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr]">
              <dt className="text-slate-500">Původně</dt>
              <dd>
                {roomLabel(current, 'původní místnost')}, {interval(reservation.startsAt, reservation.endsAt)}
              </dd>
              <dt className="text-slate-500">Nově</dt>
              <dd className="font-medium">
                {roomLabel(proposal.room)}, {interval(proposal.startsAt, proposal.endsAt)}
              </dd>
            </dl>
            <dl
              aria-label="Dopad na účastníky"
              className="grid gap-2 rounded-lg border border-slate-200 p-3 text-sm sm:grid-cols-[auto_1fr]"
            >
              {impact && (
                <>
                  <dt className="text-slate-500">Přihlášeno</dt>
                  <dd>{impact.registered}</dd>
                  <dt className="text-slate-500">Čekající</dt>
                  <dd>{impact.waitlisted}</dd>
                </>
              )}
              <dt className="text-slate-500">Kapacita nové místnosti</dt>
              <dd>{proposal.room ? proposal.room.capacity : 'není známa'}</dd>
            </dl>
            {proposal.room && impact && proposal.room.capacity < impact.registered && (
              <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">
                Místnost nepojme všech {impact.registered} přihlášených. Server změnu odmítne; přihlášení se
                automaticky nepřesouvají na čekací listinu.
              </p>
            )}
            {proposal.room?.requiresApproval && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                Tato místnost vyžaduje schválení. Po změně bude rezervace čekat na správce prostor.
              </p>
            )}
            <p className="text-sm text-slate-600">
              Změna zavře případné přihlašování na akci. Dostupnost se při potvrzení ověří znovu.
            </p>
            {change.isError && (
              <div role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">
                <p>{change.error.message}</p>
                {conflicts.length > 0 && (
                  <ul className="mt-2 list-disc pl-5">
                    {conflicts.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setProposal(null)} disabled={change.isPending}>
                Zpět na výběr
              </Button>
              <Button onClick={() => change.mutate(proposal)} disabled={change.isPending}>
                {change.isPending ? 'Ukládám…' : 'Potvrdit změnu'}
              </Button>
            </DialogFooter>
          </section>
        ) : (
          <div className="space-y-5">
            {staleReasons && (
              <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <p>Vybraný termín už není volný. Nabídka níže je aktualizovaná.</p>
                {staleReasons.length > 0 && (
                  <ul className="mt-2 list-disc pl-5">
                    {staleReasons.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            <section aria-labelledby="change-alternatives">
              <h3 id="change-alternatives" className="font-medium">
                Navržené alternativy
              </h3>
              {alternatives.isPending ? (
                <p className="mt-2 text-sm text-slate-500" role="status">
                  Hledám volné místnosti a termíny…
                </p>
              ) : alternatives.isError ? (
                <p className="mt-2 text-sm text-rose-800" role="alert">
                  Alternativy se nepodařilo načíst: {alternatives.error.message}
                </p>
              ) : alternatives.data.length === 0 ? (
                <p className="mt-2 text-sm text-slate-600">
                  Žádná vhodná alternativa se nenašla. Zkuste vlastní termín níže.
                </p>
              ) : (
                <div className="mt-2 space-y-3">
                  {[
                    { title: 'Jiná místnost ve stejném čase', items: otherRooms },
                    { title: 'Stejná místnost v jiném čase', items: sameRoom },
                  ]
                    .filter((group) => group.items.length > 0)
                    .map((group) => (
                      <div key={group.title}>
                        <h4 className="text-sm text-slate-500">{group.title}</h4>
                        <ul className="mt-1 divide-y divide-slate-100 rounded-lg border border-slate-200">
                          {group.items.map((item) => (
                            <li
                              key={`${item.room.id}:${item.startsAt}`}
                              className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                            >
                              <span className="min-w-0">
                                <span className="block font-medium">
                                  {roomLabel(item.room)} · kapacita {item.room.capacity}
                                </span>
                                <span className="block text-slate-600">
                                  {interval(item.startsAt, item.endsAt)}
                                </span>
                                {item.room.requiresApproval && (
                                  <span className="block text-xs text-amber-800">Vyžaduje schválení</span>
                                )}
                              </span>
                              <Button
                                size="sm"
                                aria-label={`Vybrat ${roomLabel(item.room)}, ${interval(item.startsAt, item.endsAt)}`}
                                onClick={() =>
                                  choose({
                                    room: item.room,
                                    roomId: item.room.id,
                                    startsAt: item.startsAt,
                                    endsAt: item.endsAt,
                                  })
                                }
                              >
                                Vybrat
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                </div>
              )}
            </section>

            <section aria-labelledby="change-custom">
              <h3 id="change-custom" className="font-medium">
                Vlastní změna
              </h3>
              <form onSubmit={submitCustom} className="mt-2 grid gap-3 sm:grid-cols-3">
                <div className="sm:col-span-3">
                  <label htmlFor="change-room" className="mb-1 block text-sm font-medium">
                    Místnost
                  </label>
                  <select
                    id="change-room"
                    name="room"
                    defaultValue={reservation.roomId}
                    className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    {!current && <option value={reservation.roomId}>Původní místnost</option>}
                    {roomChoices.map((room) => (
                      <option key={room.id} value={room.id}>
                        {roomLabel(room)} (kapacita {room.capacity}
                        {room.requiresApproval ? ', vyžaduje schválení' : ''})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="change-from" className="mb-1 block text-sm font-medium">
                    Začátek · Praha
                  </label>
                  <Input
                    id="change-from"
                    name="from"
                    type="datetime-local"
                    defaultValue={toPragueInput(reservation.startsAt)}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="change-to" className="mb-1 block text-sm font-medium">
                    Konec · Praha
                  </label>
                  <Input
                    id="change-to"
                    name="to"
                    type="datetime-local"
                    defaultValue={toPragueInput(reservation.endsAt)}
                    required
                  />
                </div>
                <div className="flex items-end">
                  <Button type="submit" variant="outline" className="w-full">
                    Pokračovat
                  </Button>
                </div>
                {formError && (
                  <p role="alert" className="text-sm text-rose-800 sm:col-span-3">
                    {formError}
                  </p>
                )}
              </form>
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
