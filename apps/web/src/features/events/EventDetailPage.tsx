import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { EventDetailSchema, RoomSchema, formatPrague, type EventDetail } from '@eventos/shared';
import { Link, useParams } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Badge, Card, PageHeader } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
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
  const [confirmCancelId, setConfirmCancelId] = useState<string>();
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
    mutationFn: (action: 'publish' | 'open' | 'close' | 'cancel') => {
      const path = `/events/${encodeURIComponent(id!)}`;
      if (action === 'publish' || action === 'cancel') return api.post(`${path}/${action}`);
      return api.patch(path, { registrationOpen: action === 'open' });
    },
    onSuccess: async () => {
      await Promise.all(
        [
          'events',
          'dashboard',
          'calendar',
          'audit',
          'notifications',
          'reservations',
          'availability',
          'occupancy',
        ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      );
      setConfirmCancelId(undefined);
    },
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
              <Badge>
                {event.audienceGroupId ? 'Jen pro vybranou skupinu' : visibilityLabels[event.visibility]}
              </Badge>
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
                {['DRAFT', 'PUBLISHED'].includes(event.status) &&
                  (confirmCancelId === event.id ? (
                    <div className="space-y-2 rounded-lg border border-rose-200 p-3">
                      <p className="text-sm">
                        Zrušit akci „{event.title}“? Aktivní rezervace a přihlášky se zruší.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="destructive"
                          disabled={manage.isPending}
                          onClick={() => manage.mutate('cancel')}
                        >
                          Potvrdit zrušení akce
                        </Button>
                        <Button
                          variant="outline"
                          disabled={manage.isPending}
                          onClick={() => {
                            manage.reset();
                            setConfirmCancelId(undefined);
                          }}
                        >
                          Zpět
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={manage.isPending}
                      onClick={() => {
                        manage.reset();
                        setConfirmCancelId(event.id);
                      }}
                    >
                      Zrušit akci
                    </Button>
                  ))}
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
                  onSaved={({ title, description, visibility, audienceGroupId }) => {
                    queryClient.setQueryData<EventDetail>(detailKey, (current) =>
                      current ? { ...current, title, description, visibility, audienceGroupId } : current,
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
          </>
        )
      )}
    </div>
  );
}
