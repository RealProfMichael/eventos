import { z } from 'zod';
import { Link } from 'react-router';
import {
  AvailabilityResponseSchema,
  BuildingSchema,
  ConflictCheckResultSchema,
  EventSchema,
  OccupancyResponseSchema,
  ReservationSchema,
  RoomSchema,
  TimeRangeSchema,
  formatPrague,
  paginated,
} from '@eventos/shared';
import { CoverageNotice } from '@/features/search/CoverageNotice';
import type { ChatToolResult } from './useAiChat';

const planningEvent = EventSchema.pick({ id: true, title: true, status: true });
const planningReservation = ReservationSchema.pick({
  id: true,
  eventId: true,
  startsAt: true,
  endsAt: true,
  status: true,
});
const myReservations = z.object({
  organized: planningReservation.array(),
  requested: planningReservation.array(),
});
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
  search_rooms: 'Katalog místností',
  get_room_detail: 'Detail místnosti',
  find_available_rooms: 'Ověření dostupnosti',
  get_room_schedule: 'Rozvrh místnosti',
  check_conflicts: 'Kontrola konfliktů',
  resolve_local_time: 'Upřesněný čas',
  list_events: 'Seznam akcí',
  get_event: 'Detail akce',
  list_my_reservations: 'Moje rezervace',
};
const eventStatus: Record<string, string> = {
  DRAFT: 'koncept',
  PUBLISHED: 'zveřejněná',
  CANCELLED: 'zrušená',
  COMPLETED: 'dokončená',
};
const reservationStatus: Record<string, string> = {
  PENDING: 'čeká na schválení',
  CONFIRMED: 'potvrzená',
  REJECTED: 'zamítnutá',
  CANCELLED: 'zrušená',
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

function Result({ name, result }: ChatToolResult) {
  switch (name) {
    case 'list_buildings': {
      const parsed = BuildingSchema.array().safeParse(result);
      if (!parsed.success) return invalid;
      return parsed.data.length ? (
        <ul className="space-y-2">
          {parsed.data.slice(0, 20).map((building) => (
            <li key={building.id}>
              <p className="font-medium">
                {building.code} · {building.name}
              </p>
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
    case 'list_events': {
      const parsed = paginated(planningEvent).safeParse(result);
      if (!parsed.success) return invalid;
      const shown = Math.min(parsed.data.items.length, 10);
      return parsed.data.items.length ? (
        <div className="space-y-2">
          <p>
            Zobrazeno {shown} z {parsed.data.total}. Seznam nezakládá akci.
          </p>
          <ul className="space-y-2">
            {parsed.data.items.slice(0, 10).map((item) => (
              <li key={item.id}>
                <Link
                  className="font-medium text-brand-700 underline"
                  to={`/events/${encodeURIComponent(item.id)}`}
                >
                  {item.title}
                </Link>
                <p className="text-xs text-slate-600">{eventStatus[item.status] ?? item.status}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p>Žádná čitelná akce.</p>
      );
    }
    case 'get_event': {
      const parsed = planningEvent
        .extend({
          registeredCount: z.number().int().nonnegative(),
          waitlistedCount: z.number().int().nonnegative(),
          reservations: planningReservation.array(),
        })
        .safeParse(result);
      if (!parsed.success) return invalid;
      return (
        <div className="space-y-2">
          <p className="font-medium">{parsed.data.title}</p>
          <p>
            {eventStatus[parsed.data.status] ?? parsed.data.status} · přihlášeno {parsed.data.registeredCount}{' '}
            · čekací listina {parsed.data.waitlistedCount}
          </p>
          {parsed.data.reservations.length === 0 && <p>Akce nemá rezervaci.</p>}
          <ul className="space-y-1">
            {parsed.data.reservations.slice(0, 5).map((item) => (
              <li key={item.id}>
                {formatPrague(item.startsAt)} – {formatPrague(item.endsAt)} (
                {reservationStatus[item.status] ?? item.status})
              </li>
            ))}
          </ul>
        </div>
      );
    }
    case 'list_my_reservations': {
      const parsed = myReservations.safeParse(result);
      if (!parsed.success) return invalid;
      const groups = [
        ['Rezervace mých akcí', parsed.data.organized],
        ['Rezervace, které jsem žádal', parsed.data.requested],
      ] as const;
      if (groups.every(([, rows]) => rows.length === 0)) return <p>Nemáte žádnou rezervaci.</p>;
      return (
        <div className="space-y-3">
          {groups.map(([label, rows]) => (
            <div key={label}>
              <p>
                {label}: zobrazeno {Math.min(rows.length, 10)} z {rows.length}.
              </p>
              <ul className="space-y-2">
                {rows.slice(0, 10).map((item) => (
                  <li key={`${label}-${item.id}`}>
                    <Link
                      className="font-medium text-brand-700 underline"
                      to={`/events/${encodeURIComponent(item.eventId)}`}
                    >
                      {formatPrague(item.startsAt)} – {formatPrague(item.endsAt)}
                    </Link>
                    <p className="text-xs text-slate-600">{reservationStatus[item.status] ?? item.status}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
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
