import type { DatesSetArg, EventClickArg } from '@fullcalendar/core';
import csLocale from '@fullcalendar/core/locales/cs';
import dayGridPlugin from '@fullcalendar/daygrid';
import listPlugin from '@fullcalendar/list';
import luxon3Plugin from '@fullcalendar/luxon3';
import FullCalendar from '@fullcalendar/react';
import timeGridPlugin from '@fullcalendar/timegrid';
import { PRAGUE_TIME_ZONE, type Building, type CalendarItem, type Room } from '@eventos/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ErrorState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, PageHeader } from '@/components/ui/primitives';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { buildingLabel, orderBuildings } from '@/lib/buildings';
import { toEvent } from './calendar-event';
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
  disabled = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  allLabel: string;
  disabled?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? '' : v)} disabled={disabled}>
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

/** Na úzkém displeji (< 640 px) mřížka nepobere názvy akcí, proto se místo ní ukáže seznam. */
function useNarrow() {
  const query = '(max-width: 639px)';
  const [narrow, setNarrow] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const onChange = () => setNarrow(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return narrow;
}

/** UC3 – Kalendář akcí a obsazenosti (měsíc / týden), data z GET /api/calendar. */
export function CalendarPage() {
  const navigate = useNavigate();
  const narrow = useNarrow();
  const [buildingId, setBuildingId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [mine, setMine] = useState(false);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);

  const buildings = useQuery({ queryKey: ['buildings'], queryFn: () => api.get<Building[]>('/buildings') });
  const rooms = useQuery({ queryKey: ['rooms', 'all'], queryFn: () => api.get<Room[]>('/rooms') });
  const filtersFailed = buildings.isError || rooms.isError;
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

  // Při přepnutí šířky přeneseme do nového zobrazení jak datum, tak volbu měsíce/týdne.
  const shown = useRef<{ date: Date; monthly: boolean } | null>(null);
  const monthly = shown.current?.monthly ?? !narrow;

  const onDatesSet = (info: DatesSetArg) => {
    shown.current = {
      date: info.view.calendar.getDate(),
      monthly: ['dayGridMonth', 'listMonth'].includes(info.view.type),
    };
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
          disabled={filtersFailed}
          options={orderBuildings(buildings.data ?? []).map((b) => ({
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
          disabled={filtersFailed}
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
      {filtersFailed && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <span>
            Nabídka budov a místností se nenačetla, filtry budova a místnost jsou dočasně nedostupné.
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void buildings.refetch();
              void rooms.refetch();
            }}
          >
            Zkusit znovu
          </Button>
        </div>
      )}
      {calendar.isError && (
        <div className="mb-4">
          <ErrorState error={calendar.error} onRetry={() => void calendar.refetch()} />
        </div>
      )}
      <Card className="p-3" aria-busy={calendar.isFetching}>
        <FullCalendar
          key={narrow ? 'narrow' : 'wide'}
          plugins={[dayGridPlugin, timeGridPlugin, listPlugin, luxon3Plugin]}
          initialView={
            narrow ? (monthly ? 'listMonth' : 'listWeek') : monthly ? 'dayGridMonth' : 'timeGridWeek'
          }
          initialDate={shown.current?.date}
          views={{ listWeek: { buttonText: 'Týden' }, listMonth: { buttonText: 'Měsíc' } }}
          noEventsContent="V tomto období nejsou žádné akce."
          locale={csLocale}
          firstDay={1}
          timeZone={PRAGUE_TIME_ZONE}
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: narrow ? 'listWeek,listMonth' : 'timeGridWeek,dayGridMonth',
          }}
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
        <span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-brand-600" /> potvrzená rezervace
        <span className="ml-3 mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-emerald-700" /> akce
        <span className="ml-3 mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-amber-600 bg-amber-100" />{' '}
        čeká na schválení
        <span className="ml-3 mr-1 inline-block h-2.5 w-2.5 rounded-sm border border-slate-400 bg-slate-200" />{' '}
        <span className="line-through">zrušeno</span> (akce byla zrušena)
      </p>
    </div>
  );
}
