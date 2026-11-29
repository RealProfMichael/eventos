import { http, HttpResponse } from 'msw';
import { RegistrationSchema, type Registration } from '@eventos/shared';
import { unauthorized } from './auth';
import { mockUser } from './data';
import { mockEvents, type StoredEvent } from './event-data';
import { mockRegistrationNotification } from './notification-data';

const error = (status: number, message: string) =>
  HttpResponse.json({ statusCode: status, message }, { status });
const missing = () => error(404, 'Akce nenalezena.');
const order = (a: Registration, b: Registration) =>
  Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id);
const occupied = (event: StoredEvent) =>
  event.registrations.filter((row) => row.status === 'REGISTERED' || row.status === 'ATTENDED').length;
const capacity = (event: StoredEvent) => event.capacityLimit ?? event.expectedAttendees;
function futureReservation(event: StoredEvent) {
  const active = event.reservations.filter((row) => row.status === 'PENDING' || row.status === 'CONFIRMED');
  return (
    active.length === 1 && active[0].status === 'CONFIRMED' && Date.parse(active[0].startsAt) > Date.now()
  );
}
function promote(event: StoredEvent) {
  for (const row of event.registrations
    .filter((row) => row.status === 'WAITLISTED')
    .sort(order)
    .slice(0, Math.max(0, capacity(event) - occupied(event)))) {
    row.status = 'REGISTERED';
    mockRegistrationNotification(event, row.userId, 'registration.created');
  }
}
function readable(event: StoredEvent, user: NonNullable<ReturnType<typeof mockUser>>) {
  const participant = event.registrations.some((row) => row.userId === user.id);
  if (user.role === 'ADMIN' || event.organizerId === user.id) return true;
  if (event.status === 'CANCELLED') return participant;
  return (
    ['PUBLISHED', 'COMPLETED'].includes(event.status) &&
    (event.visibility === 'PUBLIC' || user.role === 'SPACE_MANAGER' || participant)
  );
}

// Shared event-data is also used by event detail/dashboard and reservation/availability mocks.
// No await between reading and committing: concurrent MSW requests cannot overbook this state.
export const registrationHandlers = [
  http.get('*/api/events/:eventId/registrations', ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const event = mockEvents.find((row) => row.id === params.eventId);
    if (!event || (user.role !== 'ADMIN' && event.organizerId !== user.id)) return missing();
    return HttpResponse.json(RegistrationSchema.array().parse([...event.registrations].sort(order)));
  }),
  http.post('*/api/events/:eventId/registrations', ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const event = mockEvents.find((row) => row.id === params.eventId);
    if (!event || !readable(event, user)) return missing();
    if (event.status !== 'PUBLISHED') return error(409, 'Přihlášky lze měnit jen u publikované akce.');
    if (!futureReservation(event))
      return error(409, 'Přihlášení vyžaduje právě jednu budoucí potvrzenou rezervaci.');
    if (!event.registrationOpen) return error(409, 'Přihlašování je zavřené.');
    let current = event.registrations.find((row) => row.userId === user.id);
    if (current && current.status !== 'CANCELLED')
      return HttpResponse.json(RegistrationSchema.parse(current), { status: 201 });
    promote(event);
    const createdAt = new Date(
      event.registrations.reduce(
        (latest, row) => Math.max(latest, Date.parse(row.createdAt) + 1),
        Date.now(),
      ),
    ).toISOString();
    const data = {
      status: occupied(event) < capacity(event) ? ('REGISTERED' as const) : ('WAITLISTED' as const),
      createdAt,
    };
    if (current) Object.assign(current, data);
    else {
      current = { id: crypto.randomUUID(), eventId: event.id, userId: user.id, ...data };
      event.registrations.push(current);
    }
    mockRegistrationNotification(event, current.userId, 'registration.created');
    return HttpResponse.json(RegistrationSchema.parse(current), { status: 201 });
  }),
  http.delete('*/api/events/:eventId/registrations/me', ({ request, params }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const event = mockEvents.find((row) => row.id === params.eventId);
    if (!event || !readable(event, user)) return missing();
    const current = event.registrations.find((row) => row.userId === user.id);
    if (!current) return error(404, 'Přihláška nenalezena.');
    if (current.status === 'CANCELLED') return HttpResponse.json(RegistrationSchema.parse(current));
    if (event.status !== 'PUBLISHED') return error(409, 'Přihlášky lze měnit jen u publikované akce.');
    if (current.status === 'ATTENDED') return error(409, 'Zaznamenanou účast nelze odhlásit.');
    current.status = 'CANCELLED';
    mockRegistrationNotification(event, current.userId, 'registration.cancelled');
    if (futureReservation(event)) promote(event);
    return HttpResponse.json(RegistrationSchema.parse(current));
  }),
];
