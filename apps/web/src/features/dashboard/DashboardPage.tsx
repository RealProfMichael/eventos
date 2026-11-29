import {
  RoleLabels,
  formatPrague,
  type Dashboard,
  type Event,
  type Registration,
  type Reservation,
} from '@eventos/shared';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Badge, Card, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const EventStatusText: Record<Event['status'], string> = {
  DRAFT: 'Koncept',
  PUBLISHED: 'Zveřejněno',
  CANCELLED: 'Zrušeno',
  COMPLETED: 'Proběhlo',
};
const ReservationStatusText: Record<Reservation['status'], string> = {
  PENDING: 'Čeká na schválení',
  CONFIRMED: 'Potvrzeno',
  REJECTED: 'Zamítnuto',
  CANCELLED: 'Zrušeno',
};
const RegistrationStatusText: Record<Registration['status'], string> = {
  REGISTERED: 'Přihlášen',
  WAITLISTED: 'Na čekací listině',
  CANCELLED: 'Zrušeno',
  ATTENDED: 'Zúčastnil jsem se',
};

function Section({
  title,
  count,
  empty,
  children,
}: {
  title: string;
  count: number;
  empty: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <h2 className="flex items-center justify-between gap-2 font-medium">
        {title}
        <Badge>{count}</Badge>
      </h2>
      {count === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">{children}</ul>
      )}
    </Card>
  );
}

function Row({ to, title, meta, status }: { to: string; title: string; meta?: string; status: string }) {
  return (
    <li>
      <Link
        to={to}
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 text-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-indigo-500"
      >
        <span className="min-w-0">
          <span className="block truncate font-medium">{title}</span>
          {meta && <span className="block text-xs text-slate-500">{meta}</span>}
        </span>
        <Badge>{status}</Badge>
      </Link>
    </li>
  );
}

/** Úvodní přehled: moje akce, rezervace, přihlášky a nepřečtené notifikace (UC1). */
export function DashboardPage() {
  const { user } = useAuth();
  const dashboard = useQuery({
    queryKey: ['dashboard', user?.id, user?.role],
    queryFn: () => api.get<Dashboard>('/me/dashboard'),
    enabled: !!user,
  });
  const data = dashboard.data;
  const titles = new Map(data?.events.map((event) => [event.id, event.title]));
  const missingIds = [
    ...new Set([
      ...(data?.registrations.map((row) => row.eventId) ?? []),
      ...(data?.reservations.map((row) => row.eventId) ?? []),
    ]),
  ].filter((id) => !titles.has(id));
  const eventDetails = useQueries({
    queries: missingIds.map((id) => ({
      queryKey: ['dashboard', user?.id, user?.role, 'title', id],
      queryFn: async () => {
        const event = await api.get<Event>(`/events/${encodeURIComponent(id)}`);
        if (event.id !== id) throw new Error('API vrátilo jinou akci.');
        return event.title;
      },
      retry: false,
    })),
  });
  missingIds.forEach((id, index) => {
    const title = eventDetails[index]?.data;
    if (title) titles.set(id, title);
  });
  const eventTitle = (eventId: string) => titles.get(eventId) ?? 'Akce';

  return (
    <div>
      <PageHeader
        title={`Ahoj, ${user?.name.split(' ')[0]} 👋`}
        description={user ? `Přihlášen jako ${RoleLabels[user.role]}.` : undefined}
      />
      {dashboard.isPending && <LoadingState />}
      {dashboard.isError && <ErrorState error={dashboard.error} onRetry={() => void dashboard.refetch()} />}
      {data && (
        <div className="space-y-4">
          <Link
            to="/notifications"
            className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm hover:bg-slate-50"
          >
            <Bell className="size-4 text-slate-500" aria-hidden />
            {data.unreadNotifications > 0
              ? `Nepřečtené notifikace: ${data.unreadNotifications}`
              : 'Žádné nepřečtené notifikace'}
          </Link>
          {data.events.length + data.reservations.length + data.registrations.length === 0 && (
            <EmptyState
              title="Zatím tu nic není"
              description="Vytvoř si akci nebo se přihlas na některou z katalogu."
            />
          )}
          <div className="grid gap-4 md:grid-cols-3">
            <Section
              title="Moje nadcházející akce"
              count={data.events.length}
              empty="Žádné nadcházející akce."
            >
              {data.events.map((event) => (
                <Row
                  key={event.id}
                  to={`/events/${event.id}`}
                  title={event.title}
                  status={EventStatusText[event.status]}
                />
              ))}
            </Section>
            <Section title="Moje rezervace" count={data.reservations.length} empty="Žádné aktivní rezervace.">
              {data.reservations.map((reservation) => (
                <Row
                  key={reservation.id}
                  to={`/events/${reservation.eventId}`}
                  title={eventTitle(reservation.eventId)}
                  meta={`${formatPrague(reservation.startsAt)} – ${formatPrague(reservation.endsAt)} · Praha`}
                  status={ReservationStatusText[reservation.status]}
                />
              ))}
            </Section>
            <Section
              title="Moje přihlášky"
              count={data.registrations.length}
              empty="Nejsi přihlášen na žádnou akci."
            >
              {data.registrations.map((registration) => (
                <Row
                  key={registration.id}
                  to={`/events/${registration.eventId}`}
                  title={eventTitle(registration.eventId)}
                  meta={`Od ${formatPrague(registration.createdAt, { dateStyle: 'medium' })}`}
                  status={RegistrationStatusText[registration.status]}
                />
              ))}
            </Section>
          </div>
        </div>
      )}
    </div>
  );
}
