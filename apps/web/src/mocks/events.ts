import {
  CalendarItemSchema,
  CalendarQuerySchema,
  CreateEventSchema,
  DashboardSchema,
  EventDetailSchema,
  EVENT_IMAGE_MAX_BYTES,
  EventImageTypeSchema,
  EventImagePositionSchema,
  DEFAULT_IMAGE_POSITION,
  type EventImage,
  EventQuerySchema,
  EventSchema,
  UpdateEventSchema,
  evaluateConflicts,
  type User,
} from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { mockEventGroups, mockUser, rooms, users } from './data';
import { mockEvents as events, mockEventRoomBlocks, type StoredEvent } from './event-data';
import { mockOccupancy } from './occupancy';
import { mockNotifications, mockNotificationRequests, mockDomainNotification } from './notification-data';
import { mockAuditLogs, recordMockAudit } from './audit-data';

let sequence = 1;
const covers = new Map<string, EventImage>();

export function resetMockEvents() {
  sequence = 1;
  covers.clear();
  events.splice(0, events.length);
  mockEventRoomBlocks.length = 0;
  mockNotifications.length = 0;
  mockNotificationRequests.clear();
  mockAuditLogs.length = 0;
}

const json = (body: object, status: number) => HttpResponse.json(body, { status });
const missing = () => json({ statusCode: 404, message: 'Akce nenalezena' }, 404);
const forbidden = () => json({ statusCode: 403, message: 'Na tuto akci nemáte oprávnění' }, 403);
const conflict = (message: string) => json({ statusCode: 409, message }, 409);
const invalid = (details?: object) => json({ statusCode: 400, message: 'Neplatný vstup', details }, 400);

function canSee(user: User, event: StoredEvent) {
  if (user.role === 'ADMIN' || user.id === event.organizerId) return true;
  const participant = event.registrations.some((registration) => registration.userId === user.id);
  if (event.audienceGroupId)
    return (
      canUseGroup(user, event.audienceGroupId) &&
      (['PUBLISHED', 'COMPLETED'].includes(event.status) || (event.status === 'CANCELLED' && participant))
    );
  if (event.status === 'CANCELLED') return participant;
  if (event.status !== 'PUBLISHED' && event.status !== 'COMPLETED') return false;
  return event.visibility === 'PUBLIC' || user.role === 'SPACE_MANAGER' || participant;
}

function canUseGroup(user: User, id: string) {
  return (
    mockEventGroups.some((group) => group.id === id) &&
    (user.role === 'ADMIN' || !!users.find((member) => member.id === user.id)?.groupIds?.includes(id))
  );
}

function audienceError(user: User, visibility: StoredEvent['visibility'], group?: string | null) {
  if (!group) return;
  if (visibility !== 'INTERNAL') return conflict('Skupinu lze vybrat jen u interní akce.');
  if (!canUseGroup(user, group)) return forbidden();
}

function canManage(user: User, event: StoredEvent) {
  return (
    user.role === 'ADMIN' ||
    ((user.role === 'ORGANIZER' || user.role === 'SPACE_MANAGER') && user.id === event.organizerId)
  );
}

function confirmed(event: StoredEvent) {
  const active = event.reservations.filter(
    (item) => item.status === 'PENDING' || item.status === 'CONFIRMED',
  );
  return (
    active.length === 1 && active[0].status === 'CONFIRMED' && Date.parse(active[0].startsAt) > Date.now()
  );
}

function checkEvent(event: StoredEvent, expected = event.expectedAttendees, limit = event.capacityLimit) {
  const registered = event.registrations.filter(
    (item) =>
      item.userId !== event.organizerId && (item.status === 'REGISTERED' || item.status === 'ATTENDED'),
  ).length;
  if (registered > (limit ?? expected)) return conflict('Nový limit nepojme již přihlášené účastníky.');
  for (const booking of event.reservations.filter(
    (item) => item.status === 'PENDING' || item.status === 'CONFIRMED',
  )) {
    const room = rooms.find((item) => item.id === booking.roomId);
    if (!room) return json({ statusCode: 404, message: 'Místnost nenalezena.' }, 404);
    const occupancy = mockOccupancy(room.id, booking.startsAt, booking.endsAt);
    const result = evaluateConflicts(
      room,
      occupancy.coverage,
      occupancy.items.filter((item) => item.refId !== booking.id),
      {
        roomId: room.id,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        expectedAttendees: Math.max(expected, limit ?? expected),
      },
    );
    if (!result.ok)
      return json(
        {
          statusCode: 409,
          message: result.conflicts.map((item) => item.message).join(' '),
          details: { conflicts: result.conflicts },
        },
        409,
      );
  }
  return null;
}

function eventDto(event: StoredEvent) {
  return EventSchema.parse({
    ...event,
    organizerName: users.find((user) => user.id === event.organizerId)?.name,
    hasImage: covers.has(event.id),
  });
}

function detail(event: StoredEvent, user: User) {
  const participants = event.registrations.filter((item) => item.userId !== event.organizerId);
  return EventDetailSchema.parse({
    ...eventDto(event),
    reservations: event.reservations.map((reservation) => ({
      ...reservation,
      note: canManage(user, event) ? reservation.note : null,
    })),
    registeredCount: participants.filter(
      (registration) => registration.status === 'REGISTERED' || registration.status === 'ATTENDED',
    ).length,
    waitlistedCount: participants.filter((registration) => registration.status === 'WAITLISTED').length,
    myRegistration: participants.find((registration) => registration.userId === user.id) ?? null,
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
          .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
          .slice(0, 50)
          .map((event) => eventDto(event)),
        reservations: events
          .flatMap((event) => event.reservations)
          .filter(
            (reservation) =>
              reservation.requestedById === user.id &&
              (reservation.status === 'PENDING' || reservation.status === 'CONFIRMED') &&
              Date.parse(reservation.endsAt) > now,
          )
          .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
          .slice(0, 50),
        registrations: events
          .filter(
            (event) =>
              event.status === 'PUBLISHED' &&
              canSee(user, event) &&
              event.organizerId !== user.id &&
              event.reservations.some((item) => item.status === 'CONFIRMED' && Date.parse(item.endsAt) > now),
          )
          .flatMap((event) =>
            event.registrations.filter(
              (registration) =>
                registration.userId === user.id &&
                (registration.status === 'REGISTERED' || registration.status === 'WAITLISTED'),
            ),
          )
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .slice(0, 50),
        unreadNotifications: mockNotifications.filter((r) => r.userId === user.id && r.readAt === null)
          .length,
      }),
      200,
    );
  }),
  http.get('*/api/calendar', ({ request }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const parsed = CalendarQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return invalid(parsed.error.flatten());
    const { from, to, buildingId, roomId, mine } = parsed.data;
    const items = events
      .filter((event) => canSee(user, event) && (!mine || event.organizerId === user.id))
      .flatMap((event) =>
        event.reservations
          // Zrušená akce zůstává vidět i se zrušenými rezervacemi (UC3 6b), stejně jako v API.
          .filter(
            (r) =>
              r.status === 'PENDING' ||
              r.status === 'CONFIRMED' ||
              (r.status === 'CANCELLED' && event.status === 'CANCELLED'),
          )
          .filter((r) => Date.parse(r.startsAt) < Date.parse(to) && Date.parse(r.endsAt) > Date.parse(from))
          .filter((r) => !roomId || r.roomId === roomId)
          .flatMap((r) => {
            const room = rooms.find((item) => item.id === r.roomId);
            if (!room || (buildingId && room.buildingId !== buildingId)) return [];
            return [
              {
                id: r.id,
                eventId: event.id,
                title: event.title,
                roomCode: room.code,
                startsAt: r.startsAt,
                endsAt: r.endsAt,
                status: r.status,
                eventStatus: event.status,
              },
            ];
          }),
      );
    items.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
    return json(CalendarItemSchema.array().parse(items), 200);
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
    visible.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id));
    const start = (parsed.data.page - 1) * parsed.data.pageSize;
    return json(
      {
        items: visible.slice(start, start + parsed.data.pageSize).map((event) => eventDto(event)),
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
    const audience = audienceError(user, parsed.data.visibility, parsed.data.audienceGroupId);
    if (audience) return audience;
    const now = new Date().toISOString();
    const event: StoredEvent = {
      id: `event-${sequence++}`,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      organizerId: user.id,
      status: 'DRAFT',
      visibility: parsed.data.visibility,
      ...(parsed.data.audienceGroupId ? { audienceGroupId: parsed.data.audienceGroupId } : {}),
      expectedAttendees: parsed.data.expectedAttendees,
      capacityLimit: parsed.data.capacityLimit ?? null,
      registrationOpen: parsed.data.registrationOpen,
      createdAt: now,
      updatedAt: now,
      reservations: [],
      registrations: [],
    };
    events.push(event);
    recordMockAudit(user, 'Event', event.id, 'created', { after: eventDto(event) });
    return json(eventDto(event), 201);
  }),
  http.post('*/api/events/:id/publish', ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    if (!canManage(user, event)) return forbidden();
    if (event.status !== 'DRAFT') return conflict('Zveřejnit lze jen koncept.');
    const audience = audienceError(user, event.visibility, event.audienceGroupId);
    if (audience) return audience;
    if (!confirmed(event)) {
      return conflict('Publikace vyžaduje právě jednu potvrzenou rezervaci.');
    }
    const problem = checkEvent(event);
    if (problem) return problem;
    recordMockAudit(user, 'Event', event.id, 'published', {
      status: { before: event.status, after: 'PUBLISHED' },
      registrationOpen: { before: event.registrationOpen, after: true },
    });
    event.status = 'PUBLISHED';
    event.registrationOpen = true;
    mockDomainNotification(event, 'event.updated', 'Akce změněna');
    event.updatedAt = new Date().toISOString();
    return json(eventDto(event), 201);
  }),
  http.post('*/api/events/:id/cancel', ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    if (!canManage(user, event)) return forbidden();
    if (event.status === 'COMPLETED') return conflict('Dokončenou akci nelze zrušit.');
    if (event.status === 'CANCELLED') return conflict('Akce už je zrušená.');
    recordMockAudit(user, 'Event', event.id, 'cancelled', {
      status: { before: event.status, after: 'CANCELLED' },
    });
    event.status = 'CANCELLED';
    mockDomainNotification(event, 'event.cancelled', 'Akce zrušena');
    event.registrationOpen = false;
    event.updatedAt = new Date().toISOString();
    for (const reservation of event.reservations) {
      if (reservation.status === 'PENDING' || reservation.status === 'CONFIRMED') {
        recordMockAudit(user, 'Reservation', reservation.id, 'cancelled', {
          status: { before: reservation.status, after: 'CANCELLED' },
        });
        reservation.status = 'CANCELLED';
      }
    }
    for (const registration of event.registrations) {
      if (registration.status === 'REGISTERED' || registration.status === 'WAITLISTED') {
        recordMockAudit(user, 'Registration', registration.id, 'cancelled', {
          status: { before: registration.status, after: 'CANCELLED' },
        });
        registration.status = 'CANCELLED';
      }
    }
    return json(eventDto(event), 201);
  }),
  http.get('*/api/events/:id/image', ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    const image = event && canSee(user, event) ? covers.get(event.id) : undefined;
    return image ? json(image, 200) : missing();
  }),
  http.post('*/api/events/:id/image', async ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    if (!canManage(user, event)) return forbidden();
    if (event.status === 'CANCELLED' || event.status === 'COMPLETED')
      return conflict('Tuto akci nelze měnit.');
    const fields = await request.formData().catch(() => null);
    const image = fields?.get('image');
    if (!(image instanceof Blob) || !image.size || image.size > EVENT_IMAGE_MAX_BYTES) return invalid();
    const type = EventImageTypeSchema.safeParse(image.type);
    if (!type.success) return invalid();
    const bytes = new Uint8Array(await image.arrayBuffer());
    const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
    const position = EventImagePositionSchema.safeParse({
      x: Number(fields?.get('x') ?? DEFAULT_IMAGE_POSITION.x),
      y: Number(fields?.get('y') ?? DEFAULT_IMAGE_POSITION.y),
    });
    if (!position.success) return invalid();
    covers.set(event.id, { contentType: type.data, base64, position: position.data });
    return json(eventDto(event), 201);
  }),
  http.patch('*/api/events/:id/image', async ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    if (!canManage(user, event)) return forbidden();
    if (event.status === 'CANCELLED' || event.status === 'COMPLETED')
      return conflict('Tuto akci nelze měnit.');
    const cover = covers.get(event.id);
    if (!cover) return missing();
    const position = EventImagePositionSchema.safeParse(await request.json().catch(() => null));
    if (!position.success) return invalid();
    covers.set(event.id, { ...cover, position: position.data });
    return json(eventDto(event), 200);
  }),
  http.delete('*/api/events/:id/image', ({ request, params }) => {
    const user = requireUser(request);
    if (!user) return unauthorized();
    const event = events.find((item) => item.id === params.id);
    if (!event || !canSee(user, event)) return missing();
    if (!canManage(user, event)) return forbidden();
    if (event.status === 'CANCELLED' || event.status === 'COMPLETED')
      return conflict('Tuto akci nelze měnit.');
    covers.delete(event.id);
    return json(eventDto(event), 200);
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
    const visibility = parsed.data.visibility ?? event.visibility;
    const group =
      parsed.data.audienceGroupId === undefined ? event.audienceGroupId : parsed.data.audienceGroupId;
    if (visibility !== event.visibility || (group ?? null) !== (event.audienceGroupId ?? null)) {
      const audience = audienceError(user, visibility, group);
      if (audience) return audience;
      if (
        event.status === 'PUBLISHED' &&
        group &&
        group !== event.audienceGroupId &&
        event.registrations.some(
          ({ userId, status }) =>
            status !== 'CANCELLED' && !users.find(({ id }) => id === userId)?.groupIds?.includes(group),
        )
      )
        return conflict('Někteří přihlášení nebo čekající účastníci nejsou členy vybrané skupiny.');
    }
    const reopening =
      event.status === 'PUBLISHED' && !event.registrationOpen && parsed.data.registrationOpen === true;
    if (reopening && !confirmed(event))
      return conflict('Otevření přihlašování vyžaduje právě jednu potvrzenou rezervaci.');
    if (reopening || parsed.data.expectedAttendees !== undefined || parsed.data.capacityLimit !== undefined) {
      const problem = checkEvent(
        event,
        parsed.data.expectedAttendees ?? event.expectedAttendees,
        parsed.data.capacityLimit ?? event.capacityLimit,
      );
      if (problem) return problem;
    }
    const changed = Object.entries(parsed.data).some(
      ([key, value]) => value !== event[key as keyof StoredEvent],
    );
    if (!changed) return json(eventDto(event), 200);
    const changes = Object.fromEntries(
      Object.entries(parsed.data)
        .filter(([key, value]) => value !== event[key as keyof StoredEvent])
        .map(([key, value]) => [key, { before: event[key as keyof StoredEvent], after: value }]),
    );
    Object.assign(event, parsed.data, { updatedAt: new Date().toISOString() });
    mockDomainNotification(event, 'event.updated', 'Akce změněna');
    recordMockAudit(user, 'Event', event.id, 'updated', changes);
    return json(eventDto(event), 200);
  }),
];
