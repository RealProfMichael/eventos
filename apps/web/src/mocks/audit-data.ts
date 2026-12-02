import { AuditLogSchema, type AuditLog, type User } from '@eventos/shared';

export const mockAuditLogs: AuditLog[] = [];

export function recordMockAudit(
  actor: User,
  entityType: string,
  entityId: string,
  action: string,
  changes: unknown,
) {
  mockAuditLogs.push(
    AuditLogSchema.parse({
      id: crypto.randomUUID(),
      actorId: actor.id,
      actorName: actor.name,
      actorType: 'USER',
      entityType,
      entityId,
      action,
      changes: structuredClone(changes),
      createdAt: new Date().toISOString(),
    }),
  );
}
