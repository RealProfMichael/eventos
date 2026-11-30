import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  OccupancyResponseSchema,
  RoomSchema,
  RoomSelectionSchema,
  formatPrague,
  parsePragueInput,
  toPragueInput,
} from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { CoverageNotice } from '../search/CoverageNotice';
import { OccupancyTimeline } from '../search/OccupancyTimeline';
import { addCalendarDays, defaultSearchWindow, weekOf, weekRange } from '../search/search-time';
import { useRoomSelection } from '../search/useRoomSelection';
import { RoomBlocks } from './RoomBlocks';

export function RoomDetailContent() {
  const { id = '' } = useParams();
  const { hasRole, user } = useAuth();
  const [initial] = useState(defaultSearchWindow);
  const [week, setWeek] = useState(() => weekOf(initial.from.slice(0, 10)));
  const [bookingDate, setBookingDate] = useState(initial.from.slice(0, 10));
  const { submit, busy, error, clearError } = useRoomSelection();
  const range = weekRange(week);
  const room = useQuery({
    queryKey: ['room', id],
    queryFn: async () => RoomSchema.parse(await api.get(`/rooms/${encodeURIComponent(id)}`)),
  });
  const occupancy = useQuery({
    queryKey: ['occupancy', id, range.from, range.to],
    queryFn: async () =>
      OccupancyResponseSchema.parse(await api.get(`/rooms/${encodeURIComponent(id)}/occupancy`, range)),
    enabled: !!room.data,
  });
  function changeWeek(next: string) {
    setWeek(next);
    setBookingDate(next);
    clearError();
  }
  function reserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void submit(() =>
      RoomSelectionSchema.parse({
        roomId: id,
        startsAt: parsePragueInput(String(form.get('from') ?? '')),
        endsAt: parsePragueInput(String(form.get('to') ?? '')),
        expectedAttendees: Number(form.get('people')),
      }),
    );
  }
  if (room.isPending) return <p role="status">Načítám místnost…</p>;
  if (room.error || !room.data)
    return (
      <div>
        <PageHeader title="Místnost nelze zobrazit" />
        <p role="alert">{room.error?.message ?? 'Místnost nenalezena.'}</p>
        <Link className="mt-3 inline-block text-brand-700 underline" to="/rooms">
          Zpět do katalogu
        </Link>
      </div>
    );
  const details = room.data;
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-16">
      <Link to="/rooms" className="text-sm text-brand-700 hover:underline">
        ← Budovy a místnosti
      </Link>
      <PageHeader
        title={`${details.buildingCode} / ${details.code}`}
        description={`${details.type} · ${details.capacity} míst · patro ${details.floor ?? 'neuvedeno'}`}
      />
      <Card>
        <div className="flex flex-wrap gap-2">
          {details.features.map((feature) => (
            <Badge key={feature}>{feature}</Badge>
          ))}
          <Badge>
            {details.requiresApproval ? 'Rezervaci schvaluje správce' : 'Bez zvláštního schválení'}
          </Badge>
          {!details.isActive && <Badge className="bg-rose-100 text-rose-800">Neaktivní místnost</Badge>}
        </div>
        <p className="mt-3 text-sm text-slate-600">{details.note ?? 'Místnost nemá doplňující poznámku.'}</p>
        <p className="mt-2 text-xs text-slate-500">
          Katalogový zdroj: {details.source}. Pokrytí rozvrhu a jeho zdroj jsou uvedeny zvlášť níže.
        </p>
      </Card>
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Týdenní obsazenost</h2>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => changeWeek(addCalendarDays(week, -7))}
              aria-label="Předchozí týden"
              disabled={busy}
            >
              ←
            </Button>
            <Button
              variant="outline"
              onClick={() => changeWeek(weekOf(toPragueInput(new Date()).slice(0, 10)))}
              disabled={busy}
            >
              Tento týden
            </Button>
            <Button
              variant="outline"
              onClick={() => changeWeek(addCalendarDays(week, 7))}
              aria-label="Následující týden"
              disabled={busy}
            >
              →
            </Button>
          </div>
        </div>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="text-sm font-medium">
            Přejít na týden podle data
            <Input
              type="date"
              value={week}
              onChange={(event) => {
                const date = event.currentTarget.value;
                if (/^\d{4}-\d{2}-\d{2}$/.test(date)) changeWeek(weekOf(date));
              }}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={occupancy.isFetching}
            onClick={() => void occupancy.refetch()}
          >
            Obnovit přehled obsazenosti
          </Button>
        </div>
        <p className="mb-3 text-sm text-slate-600">
          {formatPrague(range.from, { dateStyle: 'long' })} až{' '}
          {formatPrague(new Date(Date.parse(range.to) - 1), { dateStyle: 'long' })}
        </p>
        {occupancy.isPending && <p role="status">Načítám obsazenost…</p>}
        {occupancy.error && (
          <div role="alert">
            <p className="text-rose-700">Obsazenost nelze načíst: {occupancy.error.message}</p>
            <Button variant="outline" className="mt-2" onClick={() => void occupancy.refetch()}>
              Zkusit znovu
            </Button>
          </div>
        )}
        {occupancy.data && (
          <>
            <CoverageNotice coverage={occupancy.data.coverage} />
            <div className="mt-4 space-y-4">
              {Array.from({ length: 7 }, (_, index) => {
                const date = addCalendarDays(week, index),
                  dayFrom = parsePragueInput(`${date}T00:00`),
                  dayTo = parsePragueInput(`${addCalendarDays(date, 1)}T00:00`);
                const items = occupancy.data.items.filter(
                  (item) =>
                    Date.parse(item.startsAt) < Date.parse(dayTo) &&
                    Date.parse(item.endsAt) > Date.parse(dayFrom),
                );
                return (
                  <div key={date} className="border-t border-slate-100 pt-3">
                    <h3 className="mb-2 text-sm font-semibold">
                      {formatPrague(dayFrom, { weekday: 'long', day: 'numeric', month: 'numeric' })}
                    </h3>
                    <OccupancyTimeline
                      items={items}
                      from={dayFrom}
                      to={dayTo}
                      verified={occupancy.data.coverage.verified}
                    />
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Card>
      {user && hasRole('SPACE_MANAGER') && (
        <RoomBlocks key={`${user.id}:${user.role}:${details.id}`} room={details} date={bookingDate} />
      )}
      {hasRole('ORGANIZER', 'SPACE_MANAGER') && (
        <Card>
          <h2 className="text-lg font-semibold">Vybrat termín pro akci</h2>
          <p className="mt-1 text-sm text-slate-600">
            Ověříme konkrétní interval znovu, i když týdenní přehled ukazuje jiné období. Výběr zatím nic
            nerezervuje.
          </p>
          <form key={bookingDate} onSubmit={reserve} className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="reserve-from" className="mb-1 block text-sm font-medium">
                Začátek
              </label>
              <Input
                id="reserve-from"
                name="from"
                disabled={busy}
                type="datetime-local"
                defaultValue={`${bookingDate}T13:00`}
                required
              />
            </div>
            <div>
              <label htmlFor="reserve-to" className="mb-1 block text-sm font-medium">
                Konec
              </label>
              <Input
                id="reserve-to"
                name="to"
                disabled={busy}
                type="datetime-local"
                defaultValue={`${bookingDate}T14:00`}
                required
              />
            </div>
            <div>
              <label htmlFor="reserve-people" className="mb-1 block text-sm font-medium">
                Počet účastníků
              </label>
              <Input
                id="reserve-people"
                name="people"
                disabled={busy}
                type="number"
                min={1}
                max={details.capacity}
                step={1}
                defaultValue={1}
                required
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" disabled={busy || !details.isActive} className="w-full">
                {busy ? 'Ověřuji…' : 'Ověřit a pokračovat'}
              </Button>
            </div>
          </form>
          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
              {error}
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
