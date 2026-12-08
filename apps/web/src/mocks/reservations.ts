import { http, HttpResponse } from 'msw';
import {
  ChangeReservationSchema,
  CreateReservationSchema,
  CreateRoomBlockSchema,
  DecideReservationSchema,
  ReservationAlternativeSchema,
  ReservationApprovalItemSchema,
  ReservationQuerySchema,
  ReservationSchema,
  RoomBlockSchema,
  RoomBlockQuerySchema,
  TimeRangeSchema,
  alternateReservationTimes,
  compareAvailability,
  evaluateConflicts,
  rankAvailability,
  sameReservationSlot,
  type Reservation,
  type User,
} from '@eventos/shared';
import { mockUser, rooms } from './data';
import { unauthorized } from './auth';
import { mockOccupancy } from './occupancy';
import { mockEventRoomBlocks, mockEvents, type StoredEvent } from './event-data';
import { mockDomainNotification } from './notification-data';
import { recordMockAudit } from './audit-data';

// Event, reservation, publish and availability handlers all read the same records.
const reservations = () => mockEvents.flatMap((event) => event.reservations);

const error = (status: number, message: string, details?: unknown) =>
  HttpResponse.json({ statusCode: status, message, ...(details ? { details } : {}) }, { status });
const canOrganize = (role: string) => ['ADMIN', 'ORGANIZER', 'SPACE_MANAGER'].includes(role);
const canDecide = (role: string) => role === 'ADMIN' || role === 'SPACE_MANAGER';
const isActive = (row: Reservation) => row.status === 'PENDING' || row.status === 'CONFIRMED';

function closeRegistration(event: StoredEvent, user: User) {
  if (event.registrationOpen) {
    recordMockAudit(user, 'Event', event.id, 'updated', { registrationOpen: { before: true, after: false } });
    event.registrationOpen = false;
    event.updatedAt = new Date().toISOString();
  }
}

function requiredCapacity(event: StoredEvent) {
  const seats = event.registrations.filter(
    (item) => item.userId !== event.organizerId && ['REGISTERED', 'ATTENDED'].includes(item.status),
  ).length;
  return Math.max(event.expectedAttendees, event.capacityLimit ?? 0, seats);
}

function alternatives(reservation: Reservation, minCapacity: number) {
  const at = { startsAt: reservation.startsAt, endsAt: reservation.endsAt };
  const rank = (room: (typeof rooms)[number], slot: typeof at) => {
    const occupancy = mockOccupancy(room.id, slot.startsAt, slot.endsAt, reservation.id);
    return rankAvailability(room, occupancy.coverage, occupancy.items, {
      minCapacity,
      windowStart: slot.startsAt,
      windowEnd: slot.endsAt,
      limit: 5,
    });
  };
  const nearby =
    Date.parse(at.startsAt) > Date.now()
      ? rooms
          .filter((room) => room.id !== reservation.roomId)
          .map((room) => rank(room, at))
          .filter((result) => result !== undefined)
          .sort(compareAvailability)
          .slice(0, 5)
          .map(({ room, reasons }) => ({
            room,
            ...at,
            reasons: ['Jiná místnost ve stejném čase.', ...reasons],
          }))
      : [];
  const sameRoom = rooms.find((room) => room.id === reservation.roomId);
  return [
    ...nearby,
    ...alternateReservationTimes(reservation).flatMap((slot) => {
      const result = sameRoom && rank(sameRoom, slot);
      return result
        ? [{ room: result.room, ...slot, reasons: ['Stejná místnost v jiný den.', ...result.reasons] }]
        : [];
    }),
  ];
}

function editable(id: string, request: Request) {
  const user = mockUser(request);
  if (!user) return { error: unauthorized() };
  if (!canOrganize(user.role)) return { error: error(403, 'Na tuto akci nemáte oprávnění') };
  const reservation = reservations().find((row) => row.id === id);
  const event = mockEvents.find((item) => item.id === reservation?.eventId);
  if (!reservation || !event) return { error: error(404, 'Rezervace nenalezena.') };
  if (user.role !== 'ADMIN' && event.organizerId !== user.id)
    return { error: error(403, 'Měnit lze pouze vlastní rezervace.') };
  if (['CANCELLED', 'COMPLETED'].includes(event.status))
    return { error: error(409, 'Ukončenou akci nelze měnit.') };
  if (!isActive(reservation) || Date.parse(reservation.endsAt) <= Date.now())
    return { error: error(409, 'Změnit lze jen stále platnou rezervaci.') };
  return { reservation, event, user };
}

const decisionHandlers = (['approve', 'reject'] as const).map((action) =>
  http.post(`*/api/reservations/:id/${action}`, async ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canDecide(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const parsed = DecideReservationSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return error(400, 'Neplatný vstup');
    const row = reservations().find((reservation) => reservation.id === params.id);
    const event = mockEvents.find((item) => item.id === row?.eventId);
    if (!row || !event) return error(404, 'Rezervace nenalezena.');
    if (parsed.data.expectedSlot && !sameReservationSlot(parsed.data.expectedSlot, row))
      return error(409, 'Rezervace se mezitím přesunula. Obnovte údaje a zkuste to znovu.');
    const status = action === 'approve' ? 'CONFIRMED' : 'REJECTED';
    const response = () =>
      HttpResponse.json(
        ReservationSchema.parse({
          ...row,
          note: user.role === 'ADMIN' || event.organizerId === user.id ? row.note : null,
        }),
        { status: 201 },
      );
    if (row.status === status && row.decidedAt) return response();
    if (['CANCELLED', 'COMPLETED'].includes(event.status)) return error(409, 'Ukončenou akci nelze měnit.');
    if (row.status !== 'PENDING') return error(409, 'Rozhodnout lze pouze čekající rezervaci.');
    if (action === 'approve') {
      if (row.requestedById === user.id || event.organizerId === user.id)
        return error(403, 'Vlastní žádost musí schválit jiný správce.');
      if (Date.parse(row.startsAt) <= Date.now()) return error(409, 'Schválit lze pouze budoucí rezervaci.');
      const registered = event.registrations.filter(
        (item) => item.userId !== event.organizerId && ['REGISTERED', 'ATTENDED'].includes(item.status),
      ).length;
      if (registered > (event.capacityLimit ?? event.expectedAttendees))
        return error(409, 'Limit akce musí pojmout všechny již přihlášené účastníky.');
      const room = rooms.find((item) => item.id === row.roomId);
      if (!room) return error(404, 'Místnost nenalezena.');
      const occupancy = mockOccupancy(room.id, row.startsAt, row.endsAt);
      const result = evaluateConflicts(
        room,
        occupancy.coverage,
        occupancy.items.filter((item) => item.kind !== 'RESERVATION' || item.refId !== row.id),
        {
          ...row,
          expectedAttendees: Math.max(event.expectedAttendees, event.capacityLimit ?? 0, registered),
        },
      );
      if (!result.ok) return error(409, 'Rezervaci nelze schválit pro daný termín.', result);
    }
    const before = { ...row };
    row.status = status;
    row.decidedAt = new Date().toISOString();
    row.decidedById = user.id;
    recordMockAudit(user, 'Reservation', row.id, action === 'approve' ? 'approved' : 'rejected', {
      reservation: { before, after: row },
    });
    mockDomainNotification(
      event,
      action === 'approve' ? 'reservation.approved' : 'reservation.rejected',
      action === 'approve' ? 'Rezervace schválena' : 'Rezervace zamítnuta',
    );
    return response();
  }),
);

export const reservationHandlers = [
  ...decisionHandlers,
  http.get('*/api/reservations/:id/alternatives', ({ request, params }) => {
    const current = editable(String(params.id), request);
    if (current.error) return current.error;
    return HttpResponse.json(
      ReservationAlternativeSchema.array().parse(
        alternatives(current.reservation, requiredCapacity(current.event)),
      ),
    );
  }),
  http.patch('*/api/reservations/:id', async ({ request, params }) => {
    const body = ChangeReservationSchema.safeParse(await request.json().catch(() => undefined));
    const current = editable(String(params.id), request);
    if (current.error) return current.error;
    if (!body.success) return error(400, 'Neplatný vstup');
    const { reservation, event, user } = current;
    const before = { ...reservation };
    if (body.data.expectedSlot && !sameReservationSlot(body.data.expectedSlot, reservation))
      return error(409, 'Rezervace se mezitím změnila. Obnovte údaje a zkuste to znovu.');
    const range = TimeRangeSchema.safeParse({
      startsAt: body.data.startsAt ?? reservation.startsAt,
      endsAt: body.data.endsAt ?? reservation.endsAt,
    });
    if (!range.success) return error(400, 'Neplatný vstup');
    const roomId = body.data.roomId ?? reservation.roomId;
    const startsAt = new Date(range.data.startsAt).toISOString();
    const endsAt = new Date(range.data.endsAt).toISOString();
    if (roomId !== reservation.roomId || startsAt !== reservation.startsAt || endsAt !== reservation.endsAt) {
      if (Date.parse(startsAt) <= Date.now()) return error(409, 'Nový termín musí být v budoucnosti.');
      const room = rooms.find((item) => item.id === roomId);
      if (!room) return error(404, 'Místnost nenalezena.');
      const expectedAttendees = requiredCapacity(event);
      const occupancy = mockOccupancy(roomId, startsAt, endsAt, reservation.id);
      const conflicts = evaluateConflicts(room, occupancy.coverage, occupancy.items, {
        roomId,
        startsAt,
        endsAt,
        expectedAttendees,
      });
      if (!conflicts.ok)
        return error(409, 'Přesun se nepodařil. Původní rezervace zůstala zachována.', {
          ...conflicts,
          alternatives: alternatives(reservation, expectedAttendees),
        });
      Object.assign(reservation, {
        roomId,
        startsAt,
        endsAt,
        status: room.requiresApproval ? 'PENDING' : 'CONFIRMED',
        decidedAt: null,
        decidedById: null,
      });
      if (room.requiresApproval) closeRegistration(event, user);
      mockDomainNotification(event, 'reservation.changed', 'Rezervace změněna');
    }
    if (body.data.note !== undefined) reservation.note = body.data.note;
    if (!sameReservationSlot(before, reservation) || before.note !== reservation.note)
      recordMockAudit(user, 'Reservation', reservation.id, 'changed', {
        reservation: { before, after: reservation },
      });
    return HttpResponse.json(ReservationSchema.parse(reservation));
  }),
  http.get('*/api/room-blocks', ({ request }) => {
    if (!mockUser(request)) return unauthorized();
    const query = RoomBlockQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return error(400, 'Neplatný vstup');
    return HttpResponse.json(
      mockEventRoomBlocks
        .filter((block) => !query.data.roomId || block.roomId === query.data.roomId)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id)),
    );
  }),
  http.post('*/api/room-blocks', async ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canDecide(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const parsed = CreateRoomBlockSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return error(400, 'Neplatný vstup');
    const { roomId, startsAt, endsAt, reason } = parsed.data;
    const now = Date.now();
    if (Date.parse(endsAt) <= now) return error(409, 'Blokace musí zasahovat do budoucího termínu.');
    const room = rooms.find((item) => item.id === roomId);
    if (!room) return error(404, 'Místnost nenalezena.');
    if (!room.isActive) return error(409, 'Blokovat lze pouze aktivní místnost.');
    const block = RoomBlockSchema.parse({
      id: crypto.randomUUID(),
      roomId,
      reason,
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      createdById: user.id,
      createdAt: new Date(now).toISOString(),
    });
    const affectedReservationIds = mockEvents
      .flatMap((event) => {
        const affected = event.reservations.filter(
          (row) =>
            row.roomId === roomId &&
            isActive(row) &&
            Date.parse(row.startsAt) < Date.parse(endsAt) &&
            Date.parse(row.endsAt) > Math.max(Date.parse(startsAt), now),
        );
        if (affected.length) {
          closeRegistration(event, user);
          mockDomainNotification(event, 'room.blocked', 'Prostor nedostupný');
        }
        return affected.map((row) => row.id);
      })
      .sort();
    mockEventRoomBlocks.push(block);
    recordMockAudit(user, 'RoomBlock', block.id, 'created', {
      block: { before: null, after: block },
      affectedReservationIds,
    });
    return HttpResponse.json({ id: block.id, affectedReservationIds }, { status: 201 });
  }),
  http.delete('*/api/room-blocks/:id', ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canDecide(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const index = mockEventRoomBlocks.findIndex((block) => block.id === params.id);
    if (index < 0) return error(404, 'Blokace nenalezena.');
    const [removed] = mockEventRoomBlocks.splice(index, 1);
    recordMockAudit(user, 'RoomBlock', removed.id, 'deleted', { block: { before: removed, after: null } });
    return HttpResponse.json({ deleted: true });
  }),
  http.get('*/api/reservations/approval-queue', ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    if (!canDecide(user.role)) return error(403, 'Na tuto akci nemáte oprávnění');
    const rows = mockEvents
      .filter((event) => event.status === 'DRAFT' || event.status === 'PUBLISHED')
      .flatMap((event) =>
        event.reservations
          .filter((row) => row.status === 'PENDING')
          .map((row) => ({
            ...row,
            requiredCapacity: Math.max(event.expectedAttendees, event.capacityLimit ?? 0),
            canApprove: row.requestedById !== user.id && event.organizerId !== user.id,
          })),
      )
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
    return HttpResponse.json(ReservationApprovalItemSchema.array().parse(rows));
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
    const registered = event.registrations.filter(
      (row) => row.userId !== event.organizerId && ['REGISTERED', 'ATTENDED'].includes(row.status),
    ).length;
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
      recordMockAudit(user, 'Event', event.id, 'updated', {
        registrationOpen: { before: true, after: false },
      });
      event.registrationOpen = false;
      event.updatedAt = new Date().toISOString();
    }
    event.reservations.push(reservation);
    mockDomainNotification(event, 'reservation.created', 'Rezervace vytvořena');
    recordMockAudit(user, 'Reservation', reservation.id, 'created', {
      reservation: { before: null, after: reservation },
    });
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
    const before = { ...reservation };
    reservation.status = 'CANCELLED';
    mockDomainNotification(event, 'reservation.cancelled', 'Rezervace zrušena');
    recordMockAudit(user, 'Reservation', reservation.id, 'cancelled', {
      reservation: { before, after: reservation },
    });
    if (event.registrationOpen) {
      recordMockAudit(user, 'Event', event.id, 'updated', {
        registrationOpen: { before: true, after: false },
      });
      event.registrationOpen = false;
      event.updatedAt = new Date().toISOString();
    }
    return HttpResponse.json(ReservationSchema.parse(reservation), { status: 201 });
  }),
];
