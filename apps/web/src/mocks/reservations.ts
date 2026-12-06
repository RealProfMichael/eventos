import { http, HttpResponse } from 'msw';
import {
  CreateReservationSchema,
  CreateRoomBlockSchema,
  RoomBlockSchema,
  ReservationQuerySchema,
  ReservationSchema,
  evaluateConflicts,
} from '@eventos/shared';
import { mockUser, rooms } from './data';
import { unauthorized } from './auth';
import { mockOccupancy } from './occupancy';
import { mockEventRoomBlocks, mockEvents } from './event-data';

// Event, reservation, publish and availability handlers all read the same records.
const reservations = () => mockEvents.flatMap((event) => event.reservations);

const error = (status: number, message: string, details?: unknown) =>
  HttpResponse.json({ statusCode: status, message, ...(details ? { details } : {}) }, { status });
const canOrganize = (role: string) => ['ADMIN', 'ORGANIZER', 'SPACE_MANAGER'].includes(role);
const canManageBlocks = (role: string) => role === 'ADMIN' || role === 'SPACE_MANAGER';

export const reservationHandlers = [
  // Blokace (WP-B-22) sdílí mockEventRoomBlocks s dostupností, takže hned ovlivní vyhledávání i nové rezervace.
  http.get('*/api/room-blocks', ({ request }) => {
    if (!mockUser(request)) return unauthorized();
    const rows = [...mockEventRoomBlocks].sort(
      (a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id),
    );
    return HttpResponse.json(RoomBlockSchema.array().parse(rows));
  }),
  http.post('*/api/room-blocks', async ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canManageBlocks(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const parsed = CreateRoomBlockSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return error(400, 'Neplatný vstup', parsed.error.flatten());
    const body = parsed.data;
    if (!rooms.some((room) => room.id === body.roomId)) return error(404, 'Místnost nenalezena.');
    const block = RoomBlockSchema.parse({
      id: `block-${crypto.randomUUID()}`,
      roomId: body.roomId,
      startsAt: body.startsAt,
      endsAt: body.endsAt,
      reason: body.reason,
      createdById: user.id,
      createdAt: new Date().toISOString(),
    });
    const affected = reservations().filter(
      (row) =>
        row.roomId === block.roomId &&
        (row.status === 'PENDING' || row.status === 'CONFIRMED') &&
        Date.parse(row.startsAt) < Date.parse(block.endsAt) &&
        Date.parse(row.endsAt) > Date.parse(block.startsAt),
    );
    const affectedReservationIds = affected.map((row) => row.id).sort();
    mockEventRoomBlocks.push(block);
    // Výpadek zastaví další přihlášky zasažených akcí (UC5 *a); smazání blokace je znovu neotevře.
    for (const event of mockEvents) {
      if (event.registrationOpen && affected.some((row) => row.eventId === event.id)) {
        event.registrationOpen = false;
        event.updatedAt = new Date().toISOString();
      }
    }
    return HttpResponse.json({ id: block.id, affectedReservationIds }, { status: 201 });
  }),
  http.delete('*/api/room-blocks/:id', ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canManageBlocks(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const index = mockEventRoomBlocks.findIndex((block) => block.id === params.id);
    if (index < 0) return error(404, 'Blokace nenalezena.');
    mockEventRoomBlocks.splice(index, 1);
    return HttpResponse.json({ deleted: true as const });
  }),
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
];
