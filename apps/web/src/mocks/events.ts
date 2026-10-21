import {
  CreateEventSchema,
  DashboardSchema,
  EventDetailSchema,
  EventQuerySchema,
  EventSchema,
  UpdateEventSchema,
  type Event,
  type Reservation,
  type User,
} from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { mockUser } from './data';

interface StoredEvent extends Event {
  reservations: Reservation[];
  registrations: {
    id: string;
    eventId: string;
    userId: string;
    status: 'REGISTERED' | 'WAITLISTED' | 'CANCELLED' | 'ATTENDED';
    createdAt: string;
  }[];
}

let sequence = 1;
const events: StoredEvent[] = [];

export function resetMockEvents() {
  sequence = 1;
  events.splice(0, events.length);
}

const json = (body: object, status: number) => HttpResponse.json(body, { status });
const missing = () => json({ statusCode: 404, message: 'Akce nenalezena' }, 404);
const forbidden = () => json({ statusCode: 403, message: 'Na tuto akci nemáte oprávnění' }, 403);
const conflict = (message: string) => json({ statusCode: 409, message }, 409);
const invalid = (details?: object) => json({ statusCode: 400, message: 'Neplatný vstup', details }, 400);

function canSee(user: User, event: StoredEvent) {
  if (user.role === 'ADMIN' || user.id === event.organizerId) return true;
  const participant = event.registrations.some((registration) => registration.userId === user.id);
  if (event.status === 'CANCELLED') return participant;
  if (event.status !== 'PUBLISHED' && event.status !== 'COMPLETED') return false;
  return event.visibility === 'PUBLIC' || user.role === 'SPACE_MANAGER' || participant;
}

function canManage(user: User, event: StoredEvent) {
  return (
    user.role === 'ADMIN' ||
    ((user.role === 'ORGANIZER' || user.role === 'SPACE_MANAGER') && user.id === event.organizerId)
  );
}

function detail(event: StoredEvent, user: User) {
  return EventDetailSchema.parse({
    ...EventSchema.parse(event),
    reservations: event.reservations.map((reservation) => ({
      ...reservation,
      note: canManage(user, event) ? reservation.note : null,
    })),
    registeredCount: event.registrations.filter(
      (registration) => registration.status === 'REGISTERED' || registration.status === 'ATTENDED',
    ).length,
    waitlistedCount: event.registrations.filter((registration) => registration.status === 'WAITLISTED')
      .length,
    myRegistration: event.registrations.find((registration) => registration.userId === user.id) ?? null,
  });
}

function requireUser(request: Request) {
  return mockUser(request);
}

export const eventHandlers = [
  http.get('*/api/me/dashboard', ({ request }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const now = Date.now();
    return json(
      DashboardSchema.parse({
        events: events
          .filter(
            (event) =>
              event.organizerId === user.id && (event.status === 'DRAFT' || event.status === 'PUBLISHED'),
          )
          .filter((event) => {
            const active = event.reservations.filter(
              (reservation) => reservation.status === 'PENDING' || reservation.status === 'CONFIRMED',
            );
            return active.length === 0 || active.some((reservation) => Date.parse(reservation.endsAt) > now);
          })
          .map((event) => EventSchema.parse(event)),
        reservations: events
          .flatMap((event) => event.reservations)
          .filter(
            (reservation) =>
              reservation.requestedById === user.id &&
              (reservation.status === 'PENDING' || reservation.status === 'CONFIRMED') &&
              Date.parse(reservation.endsAt) > now,
          ),
        registrations: events.flatMap((event) =>
          event.registrations.filter(
            (registration) =>
              registration.userId === user.id &&
              (registration.status === 'REGISTERED' || registration.status === 'WAITLISTED'),
          ),
        ),
        unreadNotifications: 0,
      }),
      200,
    );
  }),
  http.get('*/api/events', ({ request }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const parsed = EventQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return invalid(parsed.error.flatten());
    const term = parsed.data.q?.trim().toLocaleLowerCase('cs');
    const visible = events.filter((event) => {
      if (!canSee(user, event)) return false;
      if (parsed.data.status && event.status !== parsed.data.status) return false;
      if (parsed.data.mine && event.organizerId !== user.id) return false;
      if (!term) return true;
      return (
        event.title.toLocaleLowerCase('cs').includes(term) ||
        (event.description ?? '').toLocaleLowerCase('cs').includes(term)
      );
    });
    const start = (parsed.data.page - 1) * parsed.data.pageSize;
    return json(
      {
        items: visible.slice(start, start + parsed.data.pageSize).map((event) => EventSchema.parse(event)),
        total: visible.length,
        page: parsed.data.page,
        pageSize: parsed.data.pageSize,
      },
      200,
    );
  }),
  http.post('*/api/events', async ({ request }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    if (user.role === 'MEMBER') return forbidden();
    const parsed = CreateEventSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return invalid(parsed.error.flatten());
    const now = new Date().toISOString();
    const event: StoredEvent = {
      id: `event-${sequence++}`,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      organizerId: user.id,
      status: 'DRAFT',
      visibility: parsed.data.visibility,
      expectedAttendees: parsed.data.expectedAttendees,
      capacityLimit: parsed.data.capacityLimit ?? null,
      registrationOpen: parsed.data.registrationOpen,
      createdAt: now,
      updatedAt: now,
      reservations: [],
      registrations: [],
    };
    events.push(event);
    return json(EventSchema.parse(event), 201);
  }),
  http.post('*/api/events/:id/publish', ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    if (!canManage(user, event)) return forbidden();
    if (event.status !== 'DRAFT') return conflict('Zveřejnit lze jen koncept.');
    const active = event.reservations.filter(
      (reservation) => reservation.status === 'PENDING' || reservation.status === 'CONFIRMED',
    );
    if (active.length !== 1 || active[0].status !== 'CONFIRMED') {
      return conflict('Publikace vyžaduje právě jednu potvrzenou rezervaci.');
    }
    return conflict(
      'Pro celý požadovaný interval nemáme ověřený aktuální rozvrh. Dostupnost nelze potvrdit.',
    );
  }),
  http.post('*/api/events/:id/cancel', ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    if (!canManage(user, event)) return forbidden();
    if (event.status === 'COMPLETED') return conflict('Dokončenou akci nelze zrušit.');
    if (event.status === 'CANCELLED') return conflict('Akce už je zrušená.');
    event.status = 'CANCELLED';
    event.registrationOpen = false;
    event.updatedAt = new Date().toISOString();
    for (const reservation of event.reservations) {
      if (reservation.status === 'PENDING' || reservation.status === 'CONFIRMED')
        reservation.status = 'CANCELLED';
    }
    for (const registration of event.registrations) {
      if (registration.status === 'REGISTERED' || registration.status === 'WAITLISTED')
        registration.status = 'CANCELLED';
    }
    return json(EventSchema.parse(event), 201);
  }),
  http.get('*/api/events/:id', ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    return json(detail(event, user), 200);
  }),
  http.patch('*/api/events/:id', async ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    if (!canManage(user, event)) return forbidden();
    if (event.status === 'CANCELLED' || event.status === 'COMPLETED')
      return conflict('Zrušenou nebo dokončenou akci nelze měnit.');
    const parsed = UpdateEventSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return invalid(parsed.error.flatten());
    Object.assign(event, parsed.data, { updatedAt: new Date().toISOString() });
    return json(EventSchema.parse(event), 200);
  }),
];
