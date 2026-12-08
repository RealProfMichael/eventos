import { buildingLabel } from '@/lib/buildings';
import { z } from 'zod';
import { Link } from 'react-router';
import {
  AvailabilityResponseSchema,
  CalendarItemSchema,
  FreeSlotSchema,
  ScheduleCoverageSchema,
  BuildingSchema,
  ConflictCheckResultSchema,
  OccupancyResponseSchema,
  RoomSchema,
  TimeRangeSchema,
  formatPrague,
} from '@eventos/shared';
import { CoverageNotice } from '@/features/search/CoverageNotice';
import type { ChatToolResult } from './useAiChat';

const searchResult = z.object({
  count: z.number().int().nonnegative(),
  rooms: RoomSchema.pick({
    id: true,
    code: true,
    capacity: true,
    type: true,
    features: true,
    requiresApproval: true,
  })
    .extend({ building: z.string() })
    .array(),
});
const toolLabels: Record<string, string> = {
  list_buildings: 'Přehled budov',
  list_event_calendar: 'Kalendář EventOS',
  list_group_calendar: 'Kalendář skupiny',
  list_my_events: 'Moje akce',
  get_event_overview: 'Přehled akce',
  inspect_room: 'Rozvrh a volné úseky',
  search_room_options: 'Ověřené možnosti',
  propose_reservation: 'Kontrola návrhu rezervace',
  search_rooms: 'Katalog místností',
  get_room_detail: 'Detail místnosti',
  find_available_rooms: 'Ověření dostupnosti',
  get_room_schedule: 'Rozvrh místnosti',
  check_conflicts: 'Kontrola konfliktů',
  resolve_local_time: 'Upřesněný čas',
};
const invalid = (
  <p className="text-amber-800">Výsledek nástroje nelze zobrazit. Ověřte údaje ručně v aplikaci.</p>
);

function RoomCard({
  room,
  building,
}: {
  room: { id: string; code: string; capacity: number; type: string; features: string[] };
  building: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <Link className="font-medium text-brand-700 underline" to={`/rooms/${encodeURIComponent(room.id)}`}>
        {building} · {room.code}
      </Link>
      <p>
        {room.type} · {room.capacity} míst
      </p>
      {room.features.length > 0 && <p className="mt-1 text-xs text-slate-600">{room.features.join(', ')}</p>}
    </div>
  );
}

const calendarResult = z.object({ items: CalendarItemSchema.array(), truncated: z.boolean() });
const optionsResult = z.object({
  checkedDays: z.number(),
  unverifiedRoomDays: z.number(),
  options: z.array(
    z.object({
      roomId: z.string(),
      roomCode: z.string(),
      buildingCode: z.string(),
      capacity: z.number(),
      requiresApproval: z.boolean(),
      free: FreeSlotSchema.array(),
    }),
  ),
});
const roomInspection = z.object({
  room: RoomSchema.pick({ id: true, code: true, buildingCode: true, capacity: true }),
  coverage: ScheduleCoverageSchema,
  free: FreeSlotSchema.array(),
});
const ownEventsResult = z.object({
  items: z.array(
    z.object({
      eventId: z.string(),
      title: z.string(),
      status: z.string(),
      expectedAttendees: z.number(),
    }),
  ),
});
const toolErrors: Record<string, string> = {
  TOOL_INVALID_ARGUMENTS: 'Vyhledávání potřebuje doplnit údaje.',
  TIME_NEEDS_CLARIFICATION: 'Datum nebo čas není jednoznačný.',
  ROOM_NOT_FOUND: 'Místnost nebyla nalezena.',
  AMBIGUOUS_ROOM: 'Kód odpovídá více místnostem. Upřesněte budovu.',
  BUILDING_NOT_FOUND: 'Budova nebyla nalezena.',
  RECOMMENDATION_NOT_FOUND: 'Nejdřív je potřeba najít ověřený termín.',
  RECOMMENDATION_PARAMETERS_CONFLICT: 'Upřesněte, zda chcete doporučený termín nebo jiný přesný čas.',
  ROOM_UNAVAILABLE: 'Pro tento termín se nepodařilo potvrdit dostupnost.',
  EVENT_DETAILS_REQUIRED: 'Vyberte vlastní akci nebo doplňte název a počet účastníků nové akce.',
  EVENT_ALREADY_RESERVED: 'Akce už má aktivní rezervaci.',
  OWN_EVENT_NOT_FOUND: 'Vlastní akce nebyla nalezena.',
  EVENT_NOT_FOUND: 'Akce nebyla nalezena.',
  TERM_NOT_FUTURE: 'Pro rezervaci zvolte budoucí termín.',
};

function SlotTimes({ free }: { free: z.infer<typeof FreeSlotSchema>[] }) {
  return (
    <ul className="space-y-1">
      {free.slice(0, 6).map(({ startsAt, endsAt }) => (
        <li key={startsAt}>
          {formatPrague(startsAt)} – {formatPrague(endsAt, { timeStyle: 'short' })}
        </li>
      ))}
    </ul>
  );
}

function Result({ name, result }: ChatToolResult) {
  const problem = z.object({ error: z.string() }).safeParse(result);
  if (problem.success) return <p>{toolErrors[problem.data.error] ?? 'Tento údaj se nepodařilo ověřit.'}</p>;
  switch (name) {
    case 'list_group_calendar':
      return <p>Přehled skupiny se zobrazí přímo v odpovědi.</p>;
    case 'list_event_calendar': {
      const parsed = calendarResult.safeParse(result);
      if (!parsed.success) return invalid;
      return parsed.data.items.length ? (
        <ul className="space-y-2">
          {parsed.data.items.map((item) => (
            <li key={item.id}>
              <Link
                className="font-medium text-brand-700 underline"
                to={`/events/${encodeURIComponent(item.eventId)}`}
              >
                {item.title}
              </Link>
              <p>
                {formatPrague(item.startsAt)} – {formatPrague(item.endsAt, { timeStyle: 'short' })} ·{' '}
                {item.roomCode}
              </p>
              {item.status === 'PENDING' && <p>Čeká na schválení</p>}
            </li>
          ))}
          {parsed.data.truncated && (
            <li>
              <Link className="underline" to="/calendar">
                Další akce v kalendáři
              </Link>
            </li>
          )}
        </ul>
      ) : (
        <p>V tomto období nejsou dostupné žádné akce v kalendáři.</p>
      );
    }
    case 'get_event_overview': {
      const parsed = ownEventsResult.shape.items.element
        .extend({
          registrationOpen: z.boolean(),
          registeredCount: z.number().optional(),
          reservations: z.array(FreeSlotSchema),
        })
        .safeParse(result);
      if (!parsed.success) return invalid;
      return (
        <div className="space-y-2">
          <Link
            className="font-medium text-brand-700 underline"
            to={`/events/${encodeURIComponent(parsed.data.eventId)}`}
          >
            {parsed.data.title}
          </Link>
          <p>Přihlášky {parsed.data.registrationOpen ? 'otevřené' : 'uzavřené'}</p>
          {parsed.data.registeredCount !== undefined && <p>Přihlášených: {parsed.data.registeredCount}</p>}
          <SlotTimes free={parsed.data.reservations} />
        </div>
      );
    }
    case 'list_my_events': {
      const parsed = ownEventsResult.safeParse(result);
      if (!parsed.success) return invalid;
      return parsed.data.items.length ? (
        <ul className="space-y-2">
          {parsed.data.items.map((item) => (
            <li key={item.eventId}>
              <Link
                className="font-medium text-brand-700 underline"
                to={`/events/${encodeURIComponent(item.eventId)}`}
              >
                {item.title}
              </Link>
              <p>
                {item.status === 'DRAFT' ? 'Koncept' : 'Zveřejněná'} · {item.expectedAttendees} účastníků
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p>Žádná odpovídající vlastní akce.</p>
      );
    }
    case 'inspect_room': {
      const parsed = roomInspection.safeParse(result);
      if (!parsed.success) return invalid;
      const { room, coverage, free } = parsed.data;
      return (
        <div className="space-y-2">
          <Link className="font-medium text-brand-700 underline" to={`/rooms/${encodeURIComponent(room.id)}`}>
            {room.buildingCode} · {room.code}
          </Link>
          <CoverageNotice coverage={coverage} />
          {coverage.verified &&
            (free.length ? <SlotTimes free={free} /> : <p>Žádný volný úsek v ověřeném období.</p>)}
        </div>
      );
    }
    case 'search_room_options': {
      const parsed = optionsResult.safeParse(result);
      if (!parsed.success) return invalid;
      return (
        <div className="space-y-2">
          <p>
            Prověřené dny: {parsed.data.checkedDays}.{' '}
            {parsed.data.unverifiedRoomDays > 0 && ' U části místností rozvrh chybí.'}
          </p>
          {!parsed.data.options.length && <p>Žádné ověřené volné varianty.</p>}
          {parsed.data.options.slice(0, 8).map((room) => (
            <div className="rounded border border-slate-200 p-2" key={room.roomId + room.free[0]?.startsAt}>
              <Link
                className="font-medium text-brand-700 underline"
                to={`/rooms/${encodeURIComponent(room.roomId)}`}
              >
                {room.buildingCode} · {room.roomCode}
              </Link>
              <p>
                {room.capacity} míst{room.requiresApproval ? ' · schvaluje správce prostor' : ''}
              </p>
              <SlotTimes free={room.free} />
            </div>
          ))}
        </div>
      );
    }
    case 'list_buildings': {
      const parsed = BuildingSchema.array().safeParse(result);
      if (!parsed.success) return invalid;
      return parsed.data.length ? (
        <ul className="space-y-2">
          {parsed.data.slice(0, 20).map((building) => (
            <li key={building.id}>
              <p className="font-medium">{buildingLabel(building)}</p>
              {building.address && <p className="text-xs text-slate-600">{building.address}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p>Nenalezeny žádné budovy.</p>
      );
    }
    case 'search_rooms': {
      const parsed = searchResult.safeParse(result);
      if (!parsed.success) return invalid;
      return (
        <div className="space-y-2">
          <p>Nalezeno: {parsed.data.count}. Katalog neprokazuje dostupnost.</p>
          {parsed.data.rooms.slice(0, 10).map((room) => (
            <RoomCard key={room.id} room={room} building={room.building} />
          ))}
          {parsed.data.rooms.length > 10 && <p>Zobrazeno prvních 10 místností.</p>}
        </div>
      );
    }
    case 'get_room_detail': {
      const parsed = RoomSchema.safeParse(result);
      return parsed.success ? (
        <div className="space-y-2">
          <RoomCard room={parsed.data} building={parsed.data.buildingCode} />
          <p>Katalog neprokazuje dostupnost.</p>
        </div>
      ) : (
        invalid
      );
    }
    case 'find_available_rooms': {
      const parsed = AvailabilityResponseSchema.safeParse(result);
      if (!parsed.success) return invalid;
      const { items, summary } = parsed.data;
      return (
        <div className="space-y-3">
          <p>
            Ověřené volné: {summary.availableRooms} · s ověřeným pokrytím: {summary.verifiedRooms} · celkem
            vyhovujících: {summary.matchingRooms}.
          </p>
          {summary.unverifiedRooms > 0 && (
            <p className="rounded bg-amber-50 p-2 text-amber-900">
              Neověřených místností: {summary.unverifiedRooms}. Nelze je považovat za volné.
            </p>
          )}
          {items.length === 0 && <p>Žádná ověřená volná místnost nebyla nalezena.</p>}
          {items.slice(0, 10).map((item) => {
            const verified = item.coverage.verified && item.coverage.source !== null;
            return (
              <div key={item.room.id} className="space-y-2">
                <RoomCard room={item.room} building={item.room.buildingCode} />
                <CoverageNotice coverage={{ ...item.coverage, verified }} />
                {verified && (
                  <ul className="space-y-1 text-xs">
                    {item.freeSlots.slice(0, 3).map((slot) => (
                      <li key={`${slot.startsAt}/${slot.endsAt}`}>
                        {formatPrague(slot.startsAt)} – {formatPrague(slot.endsAt)} (Europe/Prague)
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          <p className="text-xs text-slate-600">
            Výsledek není rezervace. Aktuální dostupnost se při rezervování znovu ověřuje.
          </p>
        </div>
      );
    }
    case 'get_room_schedule': {
      const parsed = OccupancyResponseSchema.safeParse(result);
      if (!parsed.success) return invalid;
      return (
        <div className="space-y-2">
          <CoverageNotice
            coverage={{
              ...parsed.data.coverage,
              verified: parsed.data.coverage.verified && parsed.data.coverage.source !== null,
            }}
          />
          {parsed.data.items.length === 0 && (
            <p>Žádné záznamy obsazenosti. Bez ověřeného pokrytí to neznamená volno.</p>
          )}
          <ul className="space-y-2">
            {parsed.data.items.slice(0, 10).map((item, i) => (
              <li key={`${item.refId}/${i}`}>
                <p>{item.title}</p>
                <p className="text-xs">
                  {formatPrague(item.startsAt)} – {formatPrague(item.endsAt)}
                </p>
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'check_conflicts': {
      const parsed = ConflictCheckResultSchema.safeParse(result);
      if (!parsed.success) return invalid;
      return (
        <div>
          <p>
            {parsed.data.ok
              ? 'Kontrola neodhalila konflikt. Nejde o potvrzenou rezervaci.'
              : 'Termín nelze potvrdit bez vyřešení uvedených překážek.'}
          </p>
          <ul className="mt-2 space-y-1">
            {parsed.data.conflicts.map((conflict, i) => (
              <li key={i}>{conflict.message}</li>
            ))}
          </ul>
        </div>
      );
    }
    case 'resolve_local_time': {
      const parsed = TimeRangeSchema.safeParse(result);
      return parsed.success ? (
        <p>
          {formatPrague(parsed.data.startsAt)} – {formatPrague(parsed.data.endsAt)} (Europe/Prague)
        </p>
      ) : (
        invalid
      );
    }
    default:
      return <p>Výsledek tohoto nástroje není v panelu podporovaný.</p>;
  }
}

export function ChatToolResultView({ tool }: { tool: ChatToolResult }) {
  return (
    <details className="rounded-lg border border-slate-200 bg-slate-50 text-xs">
      <summary className="cursor-pointer rounded-lg px-3 py-2 font-medium focus-visible:outline-brand-500">
        {toolLabels[tool.name] ?? 'Dokončený nástroj'}
      </summary>
      <div className="border-t border-slate-200 p-3">
        <Result {...tool} />
      </div>
    </details>
  );
}
