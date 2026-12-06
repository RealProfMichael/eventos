import { AuditLogSchema, AuditQuerySchema } from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { mockUser } from './data';
import { mockEvents } from './event-data';
import { mockAuditLogs } from './audit-data';

export const auditHandlers = [
  http.get('*/api/audit', ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const parsed = AuditQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success)
      return HttpResponse.json({ statusCode: 400, message: 'Neplatný vstup' }, { status: 400 });
    const query = parsed.data;
    const event =
      query.eventId === undefined ? undefined : mockEvents.find((row) => row.id === query.eventId);
    if (query.eventId !== undefined && (!event || (user.role !== 'ADMIN' && event.organizerId !== user.id)))
      return HttpResponse.json({ statusCode: 404, message: 'Historie akce není dostupná.' }, { status: 404 });

    const rows = mockAuditLogs.filter((row) => {
      if (query.entityType !== undefined && row.entityType !== query.entityType) return false;
      if (query.entityId !== undefined && row.entityId !== query.entityId) return false;
      if (query.actorType !== undefined && row.actorType !== query.actorType) return false;
      if (query.action !== undefined && row.action !== query.action) return false;
      const createdAt = Date.parse(row.createdAt);
      if (query.from !== undefined && createdAt < Date.parse(query.from)) return false;
      if (query.to !== undefined && createdAt >= Date.parse(query.to)) return false;
      if (event) {
        return (
          (row.entityType === 'Event' && event.id === row.entityId) ||
          (row.entityType === 'Reservation' && event.reservations.some((r) => r.id === row.entityId)) ||
          (row.entityType === 'Registration' && event.registrations.some((r) => r.id === row.entityId))
        );
      }
      if (user.role === 'ADMIN') return true;
      return mockEvents.some((event) => {
        if (row.entityType === 'Event') return row.entityId === event.id && event.organizerId === user.id;
        if (row.entityType === 'Reservation')
          return event.organizerId === user.id && event.reservations.some((r) => r.id === row.entityId);
        if (row.entityType === 'Registration')
          return event.registrations.some(
            (r) => r.id === row.entityId && (event.organizerId === user.id || r.userId === user.id),
          );
        return false;
      });
    });
    rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id));
    return HttpResponse.json(AuditLogSchema.array().parse(rows));
  }),
];
