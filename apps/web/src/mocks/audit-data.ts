import { AuditLogSchema, type ActorType, type AuditLog, type User } from '@eventos/shared';

export const mockAuditLogs: AuditLog[] = [];

export function resetMockAuditLogs() {
  mockAuditLogs.length = 0;
}

export function recordMockAudit(
  actor: User,
  entityType: string,
  entityId: string,
  action: string,
  changes: unknown,
  actorType: ActorType = 'USER',
) {
  mockAuditLogs.push(
    AuditLogSchema.parse({
      id: crypto.randomUUID(),
      actorId: actorType === 'SYSTEM' ? null : actor.id,
      actorType,
      entityType,
      entityId,
      action,
      changes: structuredClone(changes),
      createdAt: new Date().toISOString(),
    }),
  );
}

/** Demo řádky pro MSW UI – včetně AI a SYSTEM, aby šlo ověřit vizuální odlišení. */
export function seedDemoAuditLogs() {
  if (mockAuditLogs.some((row) => row.id.startsWith('audit-demo-'))) return;
  const now = Date.now();
  const row = (
    id: string,
    offsetMs: number,
    actorType: ActorType,
    actorId: string | null,
    entityType: string,
    entityId: string,
    action: string,
    changes: unknown,
  ) =>
    AuditLogSchema.parse({
      id,
      actorId,
      actorType,
      entityType,
      entityId,
      action,
      changes,
      createdAt: new Date(now - offsetMs).toISOString(),
    });

  mockAuditLogs.push(
    row('audit-demo-ai', 3_600_000, 'AI', 'organizer', 'Reservation', 'res-demo-1', 'changed', {
      roomId: { before: 'r1', after: 'r3' },
      startsAt: { before: '2035-10-22T11:00:00.000Z', after: '2035-10-22T11:00:00.000Z' },
    }),
    row('audit-demo-published', 86_400_000, 'USER', 'organizer', 'Event', 'event-demo-1', 'published', {
      status: { before: 'DRAFT', after: 'PUBLISHED' },
    }),
    row('audit-demo-created', 90_000_000, 'USER', 'organizer', 'Event', 'event-demo-1', 'created', {
      after: { title: 'Demo workshop', expectedAttendees: 30 },
    }),
    row('audit-demo-system', 172_800_000, 'SYSTEM', null, 'Registration', 'reg-demo-1', 'promoted', {
      status: { before: 'WAITLISTED', after: 'REGISTERED' },
    }),
  );
}
