import { http, HttpResponse } from 'msw';
import {
  ALTERNATIVE_LIMITS,
  ChangeReservationSchema,
  CreateReservationSchema,
  ReservationAlternativeSchema,
  ReservationChangeConflictSchema,
  TimeRangeSchema,
  compareAvailability,
  rankAvailability,
  sameRoomSearchWindow,
  sameRoomSlots,
  ReservationQuerySchema,
  ReservationSchema,
  evaluateConflicts,
} from '@eventos/shared';
import { mockUser, rooms } from './data';
import { unauthorized } from './auth';
import { mockOccupancy } from './occupancy';
import { mockEvents } from './event-data';

// Event, reservation, publish and availability handlers all read the same records.
const reservations = () => mockEvents.flatMap((event) => event.reservations);

const error = (status: number, message: string, details?: unknown) =>
  HttpResponse.json({ statusCode: status, message, ...(details ? { details } : {}) }, { status });
const canOrganize = (role: string) => ['ADMIN', 'ORGANIZER', 'SPACE_MANAGER'].includes(role);

/** Alternativy pro rezervaci se stejnými pravidly jako API (GET /alternatives i 409 z PATCH, UC5 6a). */
function mockAlternatives(
  reservation: { id: string; roomId: string; startsAt: string; endsAt: string },
  event: (typeof mockEvents)[number],
) {
  const registered = event.registrations.filter((row) => row.status === 'REGISTERED').length;
  const minCapacity = Math.max(event.expectedAttendees, event.capacityLimit ?? 0, registered);
  const original = { startsAt: reservation.startsAt, endsAt: reservation.endsAt };
  const otherRooms = rooms
    .filter((room) => room.id !== reservation.roomId)
    .flatMap((room) => {
      const occupancy = mockOccupancy(room.id, original.startsAt, original.endsAt);
      const ranked = rankAvailability(room, occupancy.coverage, occupancy.items, {
        minCapacity,
        windowStart: original.startsAt,
        windowEnd: original.endsAt,
        limit: 1,
      });
      return ranked ? [ranked] : [];
    })
    .sort(compareAvailability)
    .slice(0, ALTERNATIVE_LIMITS.otherRooms)
    .map((item) => ({
      room: item.room,
      ...original,
      reasons: ['Jiná místnost ve stejném čase.', ...item.reasons],
    }));
  const room = rooms.find((item) => item.id === reservation.roomId);
  const now = new Date();
  const full = room?.isActive ? sameRoomSearchWindow(original, now) : null;
  const window =
    room && full
      ? sameRoomSearchWindow(
          original,
          now,
          mockOccupancy(room.id, full.windowStart, full.windowEnd, reservation.id).coverage,
        )
      : null;
  let sameRoom: {
    room: (typeof otherRooms)[number]['room'];
    startsAt: string;
    endsAt: string;
    reasons: string[];
  }[] = [];
  if (room && window) {
    const occupancy = mockOccupancy(room.id, window.windowStart, window.windowEnd, reservation.id);
    const ranked = rankAvailability(room, occupancy.coverage, occupancy.items, {
      minCapacity,
      ...window,
      durationMinutes: (Date.parse(original.endsAt) - Date.parse(original.startsAt)) / 60_000,
      limit: 1,
    });
    if (ranked)
      sameRoom = sameRoomSlots(ranked.freeSlots, original).map((slot) => ({
        room: ranked.room,
        ...slot,
        reasons: ['Stejná místnost v jiném čase.', ...ranked.reasons],
      }));
  }
  return [...otherRooms, ...sameRoom];
}

export const reservationHandlers = [
  http.get('*/api/reservations', ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const query = ReservationQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return error(400, 'Neplatný vstup');
    const event = mockEvents.find((item) => item.id === query.data.eventId);
    if (query.data.eventId && (!event || (user.role !== 'ADMIN' && event.organizerId !== user.id)))
      return error(404, 'Akce nenalezena.');
    const own = user.role !== 'ADMIN' || query.data.mine;
    const result = reservations()
      .filter(
        (row) =>
          (!query.data.eventId || row.eventId === query.data.eventId) &&
          (!query.data.status || row.status === query.data.status) &&
          (!own || mockEvents.some((item) => item.id === row.eventId && item.organizerId === user.id)),
      )
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
    return HttpResponse.json(ReservationSchema.array().parse(result));
  }),
  http.post('*/api/reservations', async ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canOrganize(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const parsed = CreateReservationSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return error(400, 'Neplatný vstup');
    const body = parsed.data;
    const event = mockEvents.find((item) => item.id === body.eventId);
    if (!event || (user.role !== 'ADMIN' && event.organizerId !== user.id))
      return error(404, 'Akce nenalezena.');
    if (['CANCELLED', 'COMPLETED'].includes(event.status)) return error(409, 'Ukončenou akci nelze měnit.');
    if (Date.parse(body.startsAt) <= Date.now())
      return error(409, 'Rezervaci lze vytvořit jen pro budoucí termín.');
    if (event.reservations.some((row) => ['PENDING', 'CONFIRMED'].includes(row.status)))
      return error(409, 'Akce už má aktivní rezervaci. Použijte změnu rezervace.');
    const registered = event.registrations.filter((row) => row.status === 'REGISTERED').length;
    if (registered > (event.capacityLimit ?? event.expectedAttendees))
      return error(409, 'Limit akce musí pojmout všechny již přihlášené účastníky.');
    const room = rooms.find((item) => item.id === body.roomId);
    if (!room) return error(404, 'Místnost nenalezena.');
    const occupancy = mockOccupancy(room.id, body.startsAt, body.endsAt);
    const checked = evaluateConflicts(room, occupancy.coverage, occupancy.items, {
      ...body,
      expectedAttendees: Math.max(event.expectedAttendees, event.capacityLimit ?? 0, registered),
    });
    if (!checked.ok) return error(409, 'Místnost nelze pro daný termín rezervovat.', checked);
    // No await between rechecking the in-memory state and committing this mock operation.
    const reservation = ReservationSchema.parse({
      id: crypto.randomUUID(),
      eventId: event.id,
      roomId: room.id,
      startsAt: new Date(body.startsAt).toISOString(),
      endsAt: new Date(body.endsAt).toISOString(),
      status: room.requiresApproval ? 'PENDING' : 'CONFIRMED',
      requestedById: user.id,
      decidedById: null,
      decidedAt: null,
      note: body.note ?? null,
    });
    if (event.registrationOpen) {
      event.registrationOpen = false;
      event.updatedAt = new Date().toISOString();
    }
    event.reservations.push(reservation);
    return HttpResponse.json(reservation, { status: 201 });
  }),
  http.post('*/api/reservations/:id/cancel', ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canOrganize(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const reservation = reservations().find((row) => row.id === params.id);
    const event = mockEvents.find((item) => item.id === reservation?.eventId);
    if (!reservation || !event || (user.role !== 'ADMIN' && event.organizerId !== user.id))
      return error(404, 'Rezervace nenalezena.');
    if (reservation.status === 'CANCELLED')
      return HttpResponse.json(ReservationSchema.parse(reservation), { status: 201 });
    if (['CANCELLED', 'COMPLETED'].includes(event.status)) return error(409, 'Ukončenou akci nelze měnit.');
    if (reservation.status === 'REJECTED' || Date.parse(reservation.endsAt) <= Date.now())
      return error(409, 'Historickou nebo zamítnutou rezervaci nelze zrušit.');
    reservation.status = 'CANCELLED';
    if (event.registrationOpen) {
      event.registrationOpen = false;
      event.updatedAt = new Date().toISOString();
    }
    return HttpResponse.json(ReservationSchema.parse(reservation), { status: 201 });
  }),
  // B-21: změna rezervace a alternativy se stejnými pravidly jako API (viz docs/RESERVATIONS.md).
  http.patch('*/api/reservations/:id', async ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canOrganize(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const parsed = ChangeReservationSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return error(400, 'Neplatný vstup', parsed.error.flatten());
    const body = parsed.data;
    const reservation = reservations().find((row) => row.id === params.id);
    const event = mockEvents.find((item) => item.id === reservation?.eventId);
    if (!reservation || !event || (user.role !== 'ADMIN' && event.organizerId !== user.id))
      return error(404, 'Rezervace nenalezena.');
    if (['CANCELLED', 'COMPLETED'].includes(event.status)) return error(409, 'Ukončenou akci nelze měnit.');
    if (reservation.status !== 'PENDING' && reservation.status !== 'CONFIRMED')
      return error(409, 'Změnit lze jen čekající nebo potvrzenou rezervaci.');
    if (Date.parse(reservation.startsAt) <= Date.now())
      return error(409, 'Probíhající nebo minulou rezervaci nelze měnit.');
    const interval = TimeRangeSchema.safeParse({
      startsAt: body.startsAt ?? reservation.startsAt,
      endsAt: body.endsAt ?? reservation.endsAt,
    });
    if (!interval.success) return error(400, 'Neplatný vstup', interval.error.flatten());
    const startsAt = new Date(interval.data.startsAt).toISOString(),
      endsAt = new Date(interval.data.endsAt).toISOString(),
      roomId = body.roomId ?? reservation.roomId;
    const moved =
      roomId !== reservation.roomId || startsAt !== reservation.startsAt || endsAt !== reservation.endsAt;
    const noteChanged = body.note !== undefined && body.note !== reservation.note;
    if (moved) {
      if (Date.parse(startsAt) <= Date.now())
        return error(409, 'Rezervaci lze přesunout jen na budoucí termín.');
      const room = rooms.find((item) => item.id === roomId);
      if (!room) return error(404, 'Místnost nenalezena.');
      const registered = event.registrations.filter((row) => row.status === 'REGISTERED').length;
      const occupancy = mockOccupancy(room.id, startsAt, endsAt, reservation.id);
      const checked = evaluateConflicts(room, occupancy.coverage, occupancy.items, {
        roomId,
        startsAt,
        endsAt,
        expectedAttendees: Math.max(event.expectedAttendees, event.capacityLimit ?? 0, registered),
      });
      if (!checked.ok)
        return error(
          409,
          'Rezervaci nelze přesunout na zvolenou místnost a termín.',
          ReservationChangeConflictSchema.parse({
            ...checked,
            alternatives: mockAlternatives(reservation, event),
          }),
        );
      Object.assign(reservation, {
        roomId,
        startsAt,
        endsAt,
        status: room.requiresApproval ? 'PENDING' : 'CONFIRMED',
        decidedAt: null,
        decidedById: null,
      });
      if (event.registrationOpen) {
        event.registrationOpen = false;
        event.updatedAt = new Date().toISOString();
      }
    }
    if (noteChanged) reservation.note = body.note ?? null;
    return HttpResponse.json(ReservationSchema.parse(reservation));
  }),
  http.get('*/api/reservations/:id/alternatives', ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const reservation = reservations().find((row) => row.id === params.id);
    const event = mockEvents.find((item) => item.id === reservation?.eventId);
    // Vlastník akce a admin; správce prostor řeší výpadky i u cizích akcí.
    const allowed =
      user.role === 'ADMIN' ||
      user.role === 'SPACE_MANAGER' ||
      (canOrganize(user.role) && event?.organizerId === user.id);
    if (!reservation || !event || !allowed) return error(404, 'Rezervace nenalezena.');
    if (reservation.status !== 'PENDING' && reservation.status !== 'CONFIRMED')
      return error(409, 'Alternativy lze hledat jen pro čekající nebo potvrzenou rezervaci.');
    if (Date.parse(reservation.startsAt) <= Date.now())
      return error(409, 'Pro probíhající nebo minulou rezervaci se alternativy nehledají.');
    return HttpResponse.json(
      ReservationAlternativeSchema.array().parse(mockAlternatives(reservation, event)),
    );
  }),
];
