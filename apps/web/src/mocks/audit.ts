import { AuditLogSchema, AuditQuerySchema } from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { mockUser } from './data';
import { mockEvents } from './event-data';
import { mockAuditLogs, seedDemoAuditLogs } from './audit-data';

export const auditHandlers = [
  http.get('*/api/audit', ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    seedDemoAuditLogs();
    const parsed = AuditQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success)
      return HttpResponse.json({ statusCode: 400, message: 'Neplatný vstup' }, { status: 400 });
    const query = parsed.data;
    const rows = mockAuditLogs.filter((row) => {
      if (query.entityType !== undefined && row.entityType !== query.entityType) return false;
      if (query.entityId !== undefined && row.entityId !== query.entityId) return false;
      if (query.actorType !== undefined && row.actorType !== query.actorType) return false;
      if (user.role === 'ADMIN') return true;
      return (
        mockEvents.some((event) => {
          if (row.entityType === 'Event') return row.entityId === event.id && event.organizerId === user.id;
          if (row.entityType === 'Reservation')
            return event.organizerId === user.id && event.reservations.some((r) => r.id === row.entityId);
          if (row.entityType === 'Registration')
            return event.registrations.some(
              (r) => r.id === row.entityId && (event.organizerId === user.id || r.userId === user.id),
            );
          // Demo seed bez navázané mockEvents: organizátor vidí vlastní actorId záznamy.
          return row.actorId === user.id;
        }) ||
        (mockEvents.length === 0 && row.actorId === user.id)
      );
    });
    rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || a.id.localeCompare(b.id));
    return HttpResponse.json(AuditLogSchema.array().parse(rows));
  }),
];
