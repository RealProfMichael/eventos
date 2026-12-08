import { NotificationSchema, NotifyAttendeesSchema } from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { mockUser, users } from './data';
import { mockEvents } from './event-data';
import { mockNotificationRequests, mockNotifications, saveMockNotifications } from './notification-data';

const error = (status: number, message: string) =>
  HttpResponse.json({ statusCode: status, message }, { status });
export const notificationHandlers = [
  http.get('*/api/notifications', ({ request }) => {
    const actor = mockUser(request);
    if (!actor) return unauthorized();
    return HttpResponse.json(
      NotificationSchema.array().parse(
        mockNotifications
          .filter((r) => r.userId === actor.id)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id)),
      ),
    );
  }),
  http.post('*/api/notifications/read-all', ({ request }) => {
    const actor = mockUser(request);
    if (!actor) return unauthorized();
    const rows = mockNotifications.filter((r) => r.userId === actor.id && r.readAt === null);
    for (const row of rows) row.readAt = new Date().toISOString();
    return HttpResponse.json({ updatedCount: rows.length }, { status: 201 });
  }),
  http.post('*/api/notifications/:id/read', ({ request, params }) => {
    const actor = mockUser(request);
    if (!actor) return unauthorized();
    const row = mockNotifications.find((r) => r.id === params.id && r.userId === actor.id);
    if (!row) return error(404, 'Notifikace nenalezena');
    row.readAt ??= new Date().toISOString();
    return HttpResponse.json(NotificationSchema.parse(row), { status: 201 });
  }),
  http.post('*/api/events/:id/notify', async ({ request, params }) => {
    const actor = mockUser(request);
    if (!actor) return unauthorized();
    if (actor.role === 'MEMBER') return error(403, 'Na tuto akci nemáte oprávnění');
    const body = NotifyAttendeesSchema.omit({ eventId: true }).safeParse(
      await request.json().catch(() => null),
    );
    if (!body.success) return error(400, 'Neplatný vstup');
    const key = request.headers.get('Idempotency-Key');
    if (key !== null && !/^[\w.-]{1,128}$/.test(key)) return error(400, 'Neplatný Idempotency-Key');
    const event = mockEvents.find((e) => e.id === params.id);
    if (!event || (actor.role !== 'ADMIN' && event.organizerId !== actor.id))
      return error(404, 'Akce nenalezena');
    const sourceKey = `notify:${actor.id}:${event.id}:${key ?? crypto.randomUUID()}`;
    const existing = mockNotificationRequests.get(sourceKey);
    if (existing)
      return existing.message === body.data.message
        ? HttpResponse.json({ recipientCount: existing.recipientCount }, { status: 201 })
        : error(409, 'Idempotency-Key již patří jiné zprávě');
    const recipients = event.registrations
      .filter((r) => r.userId !== event.organizerId && r.status !== 'CANCELLED')
      .filter(
        (r) =>
          !event.audienceGroupId ||
          users.find(({ id }) => id === r.userId)?.groupIds?.includes(event.audienceGroupId),
      )
      .map((r) => r.userId);
    saveMockNotifications(
      recipients,
      sourceKey,
      'event.message',
      `Zpráva: ${event.title}`,
      body.data.message,
      event.id,
    );
    const recipientCount = new Set(recipients).size;
    mockNotificationRequests.set(sourceKey, { message: body.data.message, recipientCount });
    return HttpResponse.json({ recipientCount }, { status: 201 });
  }),
];
