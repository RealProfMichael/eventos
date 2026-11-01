import { http, HttpResponse } from 'msw';
import {
  CreateEventSchema,
  CreateReservationSchema,
  EventSchema,
  ReservationSchema,
  ReservationQuerySchema,
  UpdateEventSchema,
  evaluateConflicts,
} from '@eventos/shared';
import { unauthorized } from './auth';
import { mockUser, rooms } from './data';
import { mockOccupancy } from './occupancy';
import { wizardEvents, wizardReservations } from './event-wizard-data';

const error = (status: number, message: string, details?: unknown) =>
  HttpResponse.json({ statusCode: status, message, ...(details ? { details } : {}) }, { status });
const canWrite = (request: Request) => {
  const user = mockUser(request);
  return !user
    ? unauthorized()
    : user.role === 'MEMBER'
      ? error(403, 'Na tuto akci nemáte oprávnění.')
      : null;
};

/** Existing B-12/B-13 request/response shapes; no new endpoint or combined write contract. */
export const eventWizardHandlers = [
  http.post('*/api/events', async ({ request }) => {
    const denied = canWrite(request);
    if (denied) return denied;
    const body = CreateEventSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return error(400, 'Zkontrolujte údaje akce.');
    const now = new Date().toISOString();
    const event = EventSchema.parse({
      ...body.data,
      description: body.data.description ?? null,
      capacityLimit: body.data.capacityLimit ?? null,
      id: crypto.randomUUID(),
      organizerId: mockUser(request)!.id,
      status: 'DRAFT',
      createdAt: now,
      updatedAt: now,
    });
    wizardEvents.push(event);
    return HttpResponse.json(event, { status: 201 });
  }),
  http.patch('*/api/events/:id', async ({ request, params }) => {
    const denied = canWrite(request);
    if (denied) return denied;
    const user = mockUser(request)!;
    const event = wizardEvents.find((item) => item.id === params.id);
    if (!event || (event.organizerId !== user.id && user.role !== 'ADMIN'))
      return error(404, 'Akce nenalezena.');
    if (event.status !== 'DRAFT') return error(409, 'Koncept již nelze tímto průvodcem měnit.');
    const body = UpdateEventSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return error(400, 'Zkontrolujte údaje akce.');
    if (
      wizardReservations.some(
        (item) => item.eventId === event.id && ['PENDING', 'CONFIRMED'].includes(item.status),
      )
    )
      return error(409, 'Koncept již má aktivní rezervaci.');
    Object.assign(event, body.data, { updatedAt: new Date().toISOString() });
    return HttpResponse.json(EventSchema.parse(event));
  }),
  http.get('*/api/reservations', ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const query = ReservationQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return error(400, 'Neplatný filtr rezervací.');
    if (
      query.data.eventId &&
      !wizardEvents.some(
        (event) =>
          event.id === query.data.eventId && (event.organizerId === user.id || user.role === 'ADMIN'),
      )
    )
      return error(404, 'Akce nenalezena.');
    return HttpResponse.json(
      ReservationSchema.array().parse(
        wizardReservations.filter(
          (item) =>
            (!query.data.eventId || item.eventId === query.data.eventId) &&
            (!query.data.status || item.status === query.data.status) &&
            ((user.role === 'ADMIN' && !query.data.mine) ||
              wizardEvents.some((event) => event.id === item.eventId && event.organizerId === user.id)),
        ),
      ),
    );
  }),
  http.post('*/api/reservations', async ({ request }) => {
    const denied = canWrite(request);
    if (denied) return denied;
    const body = CreateReservationSchema.safeParse(await request.json().catch(() => null));
    if (!body.success) return error(400, 'Zkontrolujte místnost a termín.');
    const user = mockUser(request)!;
    const event = wizardEvents.find((item) => item.id === body.data.eventId);
    if (!event || (event.organizerId !== user.id && user.role !== 'ADMIN'))
      return error(404, 'Akce nenalezena.');
    if (event.status === 'CANCELLED' || event.status === 'COMPLETED')
      return error(409, 'Ukončenou akci nelze měnit.');
    if (Date.parse(body.data.startsAt) <= Date.now())
      return error(409, 'Rezervaci lze vytvořit jen pro budoucí termín.');
    if (
      wizardReservations.some(
        (item) => item.eventId === event.id && ['PENDING', 'CONFIRMED'].includes(item.status),
      )
    )
      return error(409, 'Akce už má aktivní rezervaci.');
    const room = rooms.find((item) => item.id === body.data.roomId);
    if (!room) return error(404, 'Místnost nenalezena.');
    const occupancy = mockOccupancy(room.id, body.data.startsAt, body.data.endsAt);
    const result = evaluateConflicts(room, occupancy.coverage, occupancy.items, {
      ...body.data,
      expectedAttendees: Math.max(event.expectedAttendees, event.capacityLimit ?? 0),
    });
    if (!result.ok) return error(409, 'Místnost nelze pro daný termín rezervovat.', result);
    const reservation = ReservationSchema.parse({
      ...body.data,
      id: crypto.randomUUID(),
      status: room.requiresApproval ? 'PENDING' : 'CONFIRMED',
      requestedById: user.id,
      decidedById: null,
      decidedAt: null,
      note: body.data.note ?? null,
    });
    wizardReservations.push(reservation);
    event.registrationOpen = false;
    return HttpResponse.json(reservation, { status: 201 });
  }),
];
