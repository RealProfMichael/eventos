import { useQuery } from '@tanstack/react-query';
import { EventSchema, EventStatuses, paginated } from '@eventos/shared';
import { Link, useSearchParams } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { eventLabels, eventQuery, visibilityLabels } from './event-view';
import { EventCover } from './EventCover';

export function EventsPage() {
  const { user, hasRole } = useAuth();
  const [params, setParams] = useSearchParams();
  const parsed = eventQuery(params);
  const query = parsed.success ? parsed.data : undefined;
  const events = useQuery({
    queryKey: ['events', 'list', user?.id, user?.role, query],
    queryFn: async () => paginated(EventSchema).parse(await api.get('/events', query)),
    enabled: !!user && !!query,
    retry: false,
  });
  const setPage = (page: number) => {
    const next = new URLSearchParams(params);
    next.set('page', String(page));
    setParams(next);
  };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title="Akce"
          description="Akce dostupné vašemu účtu. Koncepty a interní obsah chrání oprávnění."
        />
        {hasRole('ORGANIZER', 'SPACE_MANAGER') && (
          <Link to="/events/new" className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white">
            Nová akce
          </Link>
        )}
      </div>
      <Card>
        <form
          key={params.toString()}
          autoComplete="off"
          className="flex flex-wrap items-end gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            const next = new URLSearchParams();
            const term = String(values.get('q') ?? '').trim(),
              status = String(values.get('status') ?? '');
            if (term) next.set('q', term);
            if (status) next.set('status', status);
            if (values.has('mine')) next.set('mine', 'true');
            setParams(next);
          }}
        >
          <div className="min-w-0 flex-1 basis-56">
            <label htmlFor="event-search" className="mb-1 block text-sm">
              Hledat v názvu a popisu
            </label>
            <Input
              id="event-search"
              name="q"
              type="search"
              autoComplete="off"
              defaultValue={params.get('q') ?? ''}
            />
          </div>
          <div>
            <label htmlFor="event-status" className="mb-1 block text-sm">
              Stav akce
            </label>
            <select
              id="event-status"
              name="status"
              defaultValue={params.get('status') ?? ''}
              className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Všechny stavy</option>
              {EventStatuses.map((status) => (
                <option key={status} value={status}>
                  {eventLabels[status]}
                </option>
              ))}
            </select>
          </div>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input name="mine" type="checkbox" defaultChecked={params.get('mine') === 'true'} />
            Pouze moje akce
          </label>
          <Button type="submit">Použít filtry</Button>
          <Button type="button" variant="outline" onClick={() => setParams({})}>
            Zrušit filtry
          </Button>
        </form>
      </Card>
      {!user ? (
        <p role="alert">Pro zobrazení akcí se přihlaste.</p>
      ) : !parsed.success ? (
        <p role="alert">Odkaz obsahuje neplatné filtry. Zrušte filtry a zkuste hledání znovu.</p>
      ) : events.isPending ? (
        <LoadingState label="Načítám akce…" />
      ) : events.isError ? (
        <ErrorState error={events.error} onRetry={() => void events.refetch()} />
      ) : (
        events.data && (
          <>
            <p role="status" className="text-sm text-slate-600">
              Nalezeno akcí: {events.data.total}
            </p>
            {events.data.items.length === 0 ? (
              <EmptyState
                title="Žádné akce k zobrazení"
                description="Zkuste změnit filtry nebo se vrátit na první stránku."
              />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {events.data.items.map((event) => (
                  <Card key={event.id} className="min-w-0">
                    {event.hasImage && (
                      <EventCover
                        eventId={event.id}
                        className="mb-4 aspect-video w-full rounded-lg object-cover"
                      />
                    )}
                    <div className="mb-3 flex flex-wrap gap-2">
                      <Badge>{eventLabels[event.status]}</Badge>
                      <Badge>
                        {event.audienceGroupId
                          ? 'Jen pro vybranou skupinu'
                          : visibilityLabels[event.visibility]}
                      </Badge>
                    </div>
                    <h2 className="break-words text-lg font-semibold">
                      <Link
                        to={`/events/${encodeURIComponent(event.id)}`}
                        className="text-brand-700 underline decoration-transparent hover:decoration-current"
                      >
                        {event.title}
                      </Link>
                    </h2>
                    {event.organizerName && (
                      <p className="text-sm text-slate-600">Pořadatel: {event.organizerName}</p>
                    )}
                    <p className="mt-2 line-clamp-3 whitespace-pre-wrap break-words text-sm text-slate-600">
                      {event.description || 'Bez popisu'}
                    </p>
                    <p className="mt-3 text-sm">Plánovaný počet účastníků: {event.expectedAttendees}</p>
                    <p className="mt-1 text-sm text-slate-500">
                      Termín, rezervaci a přihlášky najdete v detailu akce.
                    </p>
                    <Link
                      to={`/events/${encodeURIComponent(event.id)}`}
                      className="mt-4 inline-block text-sm text-brand-700 underline"
                    >
                      Zobrazit detail
                    </Link>
                  </Card>
                ))}
              </div>
            )}
            <nav aria-label="Stránkování akcí" className="flex flex-wrap items-center justify-between gap-3">
              <Button
                variant="outline"
                disabled={events.data.page <= 1}
                onClick={() => setPage(events.data.page - 1)}
              >
                Předchozí
              </Button>
              <span className="text-sm">
                Stránka {events.data.page} z{' '}
                {Math.max(1, Math.ceil(events.data.total / events.data.pageSize))}
              </span>
              <Button
                variant="outline"
                disabled={events.data.page * events.data.pageSize >= events.data.total}
                onClick={() => setPage(events.data.page + 1)}
              >
                Další
              </Button>
            </nav>
          </>
        )
      )}
    </div>
  );
}
