import type { DatesSetArg, EventClickArg, EventInput } from '@fullcalendar/core';
import csLocale from '@fullcalendar/core/locales/cs';
import dayGridPlugin from '@fullcalendar/daygrid';
import luxon3Plugin from '@fullcalendar/luxon3';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { PRAGUE_TIME_ZONE, type Building, type CalendarItem, type Room } from '@eventos/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { ErrorState } from '@/components/states';
import { Card, PageHeader } from '@/components/ui/primitives';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { buildingLabel, orderBuildings } from '@/lib/buildings';
import { toInstant } from './calendar-range';

/** Select nemůže mít prázdnou hodnotu, "žádný filtr" proto značí tento zástupce. */
const ALL = '__all__';

function Filter({
  id,
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  allLabel: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? '' : v)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Potvrzená rezervace je plná indigo barva, čekající na schválení je světlá s oranžovým okrajem. */
function toEvent(item: CalendarItem): EventInput {
  const pending = item.status === 'PENDING';
  return {
    id: item.id,
    title: `${item.title} · ${item.roomCode}`,
    start: item.startsAt,
    end: item.endsAt,
    extendedProps: { eventId: item.eventId },
    backgroundColor: pending ? '#fef3c7' : '#4f46e5',
    borderColor: pending ? '#d97706' : '#4338ca',
    textColor: pending ? '#78350f' : '#ffffff',
  };
}

/** UC3 – Kalendář akcí a obsazenosti (měsíc / týden), data z GET /api/calendar. */
export function CalendarPage() {
  const navigate = useNavigate();
  const [buildingId, setBuildingId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [mine, setMine] = useState(false);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);

  const buildings = useQuery({ queryKey: ['buildings'], queryFn: () => api.get<Building[]>('/buildings') });
  const rooms = useQuery({ queryKey: ['rooms', 'all'], queryFn: () => api.get<Room[]>('/rooms') });
  const roomOptions = useMemo(
    () =>
      (rooms.data ?? [])
        .filter((room) => !buildingId || room.buildingId === buildingId)
        .map((room) => ({ value: room.id, label: room.code })),
    [rooms.data, buildingId],
  );

  const calendar = useQuery({
    queryKey: ['calendar', range?.from, range?.to, buildingId, roomId, mine],
    queryFn: () =>
      api.get<CalendarItem[]>('/calendar', {
        from: range?.from,
        to: range?.to,
        buildingId,
        roomId,
        mine: mine ? 'true' : undefined,
      }),
    enabled: range !== null,
    placeholderData: keepPreviousData,
  });
  const events = useMemo(() => (calendar.data ?? []).map(toEvent), [calendar.data]);

  const onDatesSet = (info: DatesSetArg) => {
    const next = { from: toInstant(info.startStr), to: toInstant(info.endStr) };
    setRange((prev) => (prev?.from === next.from && prev.to === next.to ? prev : next));
  };
  const onEventClick = (info: EventClickArg) => {
    info.jsEvent.preventDefault();
    void navigate(`/events/${info.event.extendedProps.eventId as string}`);
  };

  return (
    <div>
      <PageHeader title="Kalendář" description="Měsíční a týdenní přehled akcí a rezervovaných místností." />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Filter
          id="calendar-building"
          label="Budova"
          value={buildingId}
          allLabel="Všechny budovy"
          options={orderBuildings(buildings.data ?? [], rooms.data).map((b) => ({
            value: b.id,
            label: buildingLabel(b),
          }))}
          onChange={(value) => {
            setBuildingId(value);
            setRoomId('');
          }}
        />
        <Filter
          id="calendar-room"
          label="Místnost"
          value={roomId}
          allLabel="Všechny místnosti"
          options={roomOptions}
          onChange={setRoomId}
        />
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
          <input
            type="checkbox"
            className="h-4 w-4 accent-brand-600"
            checked={mine}
            onChange={(event) => setMine(event.target.checked)}
          />
          Jen moje akce
        </label>
      </div>
      {calendar.isError && (
        <div className="mb-4">
          <ErrorState error={calendar.error} onRetry={() => void calendar.refetch()} />
        </div>
      )}
      <Card className="p-3" aria-busy={calendar.isFetching}>
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, luxon3Plugin]}
          initialView="dayGridMonth"
          locale={csLocale}
          firstDay={1}
          timeZone={PRAGUE_TIME_ZONE}
          headerToolbar={{ left: 'prev,next today', center: 'title', right: 'dayGridMonth,timeGridWeek' }}
          height="auto"
          dayMaxEvents={3}
          dayCellContent={({ dayNumberText, isToday }) =>
            isToday ? (
              <span className="rounded-md bg-slate-700 px-1.5 py-0.5 text-xs font-medium text-white">
                {dayNumberText} · Dnes
              </span>
            ) : (
              dayNumberText
            )
          }
          nowIndicator
          eventInteractive
          eventTimeFormat={{ hour: '2-digit', minute: '2-digit', hour12: false }}
          events={events}
          datesSet={onDatesSet}
          eventClick={onEventClick}
        />
      </Card>
      <p className="mt-3 text-sm text-slate-600" role="status">
        {calendar.isFetching
          ? 'Načítám…'
          : calendar.isSuccess && events.length === 0
            ? 'V tomto období nejsou žádné akce.'
            : '\u00a0'}
      </p>
      <p className="text-xs text-slate-500">
        <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-brand-600" /> potvrzeno
        <span className="ml-3 mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-amber-600 bg-amber-100" />{' '}
        čeká na schválení
      </p>
    </div>
  );
}
