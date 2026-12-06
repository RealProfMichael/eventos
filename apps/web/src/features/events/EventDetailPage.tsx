import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EventDetailSchema, RoomSchema, formatPrague, type EventDetail } from '@eventos/shared';
import { Link, useParams } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Badge, Card, PageHeader } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { AuditHistory } from '@/features/audit/AuditPage';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { eventLabels, registrationWritesAvailable, reservationLabels, visibilityLabels } from './event-view';
import { EventRegistration } from './EventRegistration';
import { ReservationMove } from './ReservationMove';
import { NotifyParticipants } from './NotifyParticipants';
import { EventCover, ManageEventCover } from './EventCover';
import { EventAbout } from './EventAbout';

export function EventDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const detailKey = ['events', 'detail', user?.id, user?.role, id] as const;
  const detail = useQuery({
    queryKey: detailKey,
    queryFn: async () => EventDetailSchema.parse(await api.get(`/events/${encodeURIComponent(id!)}`)),
    enabled: !!id && !!user,
    retry: false,
  });
  const rooms = useQuery({
    queryKey: ['rooms', 'all'],
    queryFn: async () => RoomSchema.array().parse(await api.get('/rooms')),
    enabled: !!detail.data?.reservations.length && !!user,
    retry: false,
  });
  const event = detail.data;
  const manage = useMutation({
    mutationFn: (action: 'publish' | 'open' | 'close') => {
      const path = `/events/${encodeURIComponent(id!)}`;
      return action === 'publish'
        ? api.post(`${path}/publish`)
        : api.patch(path, { registrationOpen: action === 'open' });
    },
    onSuccess: () =>
      Promise.all(
        [['events'], ['dashboard'], ['calendar'], ['audit']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
  const canManage =
    user?.role === 'ADMIN' ||
    (event?.organizerId === user?.id && (user?.role === 'ORGANIZER' || user?.role === 'SPACE_MANAGER'));
  const hasFutureReservation = event?.reservations.some(
    (row) => row.status === 'CONFIRMED' && Date.parse(row.startsAt) > Date.now(),
  );
  return (
    <div className="space-y-5 [&_h1]:break-words">
      <Link to="/events" className="inline-block text-sm text-brand-700 underline">
        Zpět na akce
      </Link>
      {!user ? (
        <p role="alert">Pro zobrazení akce se přihlaste.</p>
      ) : !id ? (
        <p role="alert">Chybí odkaz na akci.</p>
      ) : detail.isPending ? (
        <LoadingState label="Načítám detail akce…" />
      ) : detail.isError ? (
        detail.error instanceof ApiError && detail.error.status === 404 ? (
          <EmptyState title="Akce není dostupná" description="Odkaz neexistuje nebo k akci nemáte přístup." />
        ) : (
          <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
        )
      ) : (
        event && (
          <>
            <PageHeader
              title={event.title}
              description={event.organizerName ? `Pořadatel: ${event.organizerName}` : undefined}
            />
            {event.hasImage && (
              <EventCover
                eventId={event.id}
                className="aspect-video w-full max-w-3xl rounded-xl object-cover"
              />
            )}
            {canManage && ['DRAFT', 'PUBLISHED'].includes(event.status) && (
              <ManageEventCover key={event.id} eventId={event.id} hasImage={!!event.hasImage} />
            )}
            <Button variant="outline" disabled={detail.isFetching} onClick={() => void detail.refetch()}>
              Obnovit údaje
            </Button>
            <div className="flex flex-wrap gap-2">
              <Badge>{eventLabels[event.status]}</Badge>
              <Badge>{visibilityLabels[event.visibility]}</Badge>
            </div>
            {canManage && (
              <div className="space-y-2">
                {event.status === 'DRAFT' && hasFutureReservation && (
                  <Button disabled={manage.isPending} onClick={() => manage.mutate('publish')}>
                    Zveřejnit a otevřít přihlášky
                  </Button>
                )}
                {event.status === 'PUBLISHED' && (event.registrationOpen || hasFutureReservation) && (
                  <Button
                    disabled={manage.isPending}
                    onClick={() => manage.mutate(event.registrationOpen ? 'close' : 'open')}
                  >
                    {event.registrationOpen ? 'Uzavřít přihlašování' : 'Otevřít přihlašování'}
                  </Button>
                )}
                {manage.isError && <p role="alert">{manage.error.message}</p>}
              </div>
            )}
            {event.status === 'CANCELLED' && (
              <p role="status" className="rounded-lg bg-rose-50 p-4 text-rose-900">
                Akce je zrušená. Zobrazené rezervace jsou její historie, nikoli nabídka volného termínu.
              </p>
            )}
            <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <div className="min-w-0 space-y-5">
                <EventAbout
                  key={`${event.id}:${user.id}:${user.role}`}
                  event={event}
                  canEdit={canManage && (event.status === 'DRAFT' || event.status === 'PUBLISHED')}
                  onSaved={({ title, description }) => {
                    queryClient.setQueryData<EventDetail>(detailKey, (current) =>
                      current ? { ...current, title, description } : current,
                    );
                    for (const key of ['events', 'calendar', 'dashboard', 'audit', 'notifications']) {
                      void queryClient.invalidateQueries({ queryKey: [key] });
                    }
                  }}
                />
                <Card>
                  <h2 className="text-lg font-semibold">Termín a místnost</h2>
                  {canManage &&
                    event.status === 'DRAFT' &&
                    !event.reservations.some(
                      (item) => item.status === 'PENDING' || item.status === 'CONFIRMED',
                    ) && (
                      <Link
                        className="mt-3 inline-block text-sm font-medium text-brand-700 underline"
                        to={`/events/new?draft=${encodeURIComponent(event.id)}`}
                      >
                        Naplánovat termín a místnost
                      </Link>
                    )}
                  {event.reservations.length === 0 ? (
                    <p className="mt-3">Akce zatím nemá rezervovanou místnost ani potvrzený termín.</p>
                  ) : (
                    <ul className="mt-4 space-y-4">
                      {[...event.reservations]
                        .sort(
                          (a, b) =>
                            Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id),
                        )
                        .map((reservation) => {
                          const room = rooms.data?.find((item) => item.id === reservation.roomId);
                          return (
                            <li key={reservation.id} className="rounded-lg border border-slate-200 p-4">
                              <Badge>{reservationLabels[reservation.status]}</Badge>
                              <p className="mt-2 break-words">
                                {formatPrague(reservation.startsAt)} až {formatPrague(reservation.endsAt)}
                              </p>
                              <Link
                                to={`/rooms/${encodeURIComponent(reservation.roomId)}`}
                                className="mt-2 inline-block text-brand-700 underline"
                              >
                                {room ? `${room.buildingCode} / ${room.code}` : 'Detail místnosti'}
                              </Link>
                              {reservation.status === 'PENDING' && (
                                <p className="mt-2 text-sm text-amber-800">
                                  Termín čeká na schválení správce prostor.
                                </p>
                              )}
                              {canManage &&
                                (event.status === 'DRAFT' || event.status === 'PUBLISHED') &&
                                (reservation.status === 'PENDING' || reservation.status === 'CONFIRMED') &&
                                Date.parse(reservation.endsAt) > Date.now() && (
                                  <ReservationMove
                                    key={`${user.id}:${user.role}:${reservation.id}`}
                                    account={`${user.id}:${user.role}`}
                                    reservation={reservation}
                                    event={event}
                                    rooms={rooms.data ?? []}
                                  />
                                )}
                            </li>
                          );
                        })}
                    </ul>
                  )}
                  {rooms.isError && (
                    <p role="status" className="mt-3 text-sm text-amber-800">
                      Názvy místností se nepodařilo načíst. Termíny rezervací zůstávají zobrazené.
                    </p>
                  )}
                </Card>
                {canManage &&
                  (event.status === 'PUBLISHED' || event.status === 'CANCELLED') &&
                  event.registeredCount + event.waitlistedCount > 0 && (
                    <NotifyParticipants key={`${event.id}:${user.id}`} eventId={event.id} />
                  )}
              </div>
              <EventRegistration
                key={`${event.id}:${user.id}:${user.role}`}
                event={event}
                available={registrationWritesAvailable}
              />
            </div>
            {(user.role === 'ADMIN' || event.organizerId === user.id) && (
              <AuditHistory
                key={`${event.id}:${user.id}:${user.role}`}
                eventId={event.id}
                account={user.id}
                role={user.role}
              />
            )}
          </>
        )
      )}
    </div>
  );
}
