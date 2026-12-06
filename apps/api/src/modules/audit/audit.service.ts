import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type AuditLog as AuditRow } from '@prisma/client';
import { AuditLogSchema, type AuditLog, type AuditQuery } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface AuditChange {
  entityType: string;
  entityId: string;
  action: string;
  changes: Prisma.InputJsonValue;
}

/** Internal server context. HTTP controllers pass only AuthUser from JwtAuthGuard. */
export type AuditActor = AuthUser | { type: 'SYSTEM' } | { type: 'AI'; userId: string; actionId: string };
type AuditResult = AuditRow & { actorName: string | null };

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** Await inside the source transaction, never from an EventEmitter listener. */
  async record(tx: Prisma.TransactionClient, actor: AuditActor, change: AuditChange) {
    let actorId: string | null;
    let actorType: 'USER' | 'AI' | 'SYSTEM';
    if ('id' in actor) {
      actorId = actor.id;
      actorType = 'USER';
    } else if (actor.type === 'SYSTEM') {
      actorId = null;
      actorType = 'SYSTEM';
    } else {
      // A-21 must mark the confirmed action EXECUTED in this same transaction before recording.
      // A proposed/cancelled/foreign action cannot label a change as AI.
      const action = await tx.aiAction.findFirst({
        where: { id: actor.actionId, userId: actor.userId, status: 'EXECUTED' },
        select: { id: true },
      });
      if (!action) throw new ForbiddenException('AI audit vyžaduje provedenou potvrzenou akci.');
      actorId = actor.userId;
      actorType = 'AI';
    }
    // Pick fields explicitly: even extra runtime properties cannot override server attribution.
    return tx.auditLog.create({
      data: {
        actorId,
        actorType,
        entityType: change.entityType,
        entityId: change.entityId,
        action: change.action,
        changes: change.changes,
      },
    });
  }

  async list(query: AuditQuery, actor: AuthUser): Promise<AuditLog[]> {
    const filters = [Prisma.sql`TRUE`];
    if (query.entityType !== undefined) filters.push(Prisma.sql`a."entityType" = ${query.entityType}`);
    if (query.entityId !== undefined) filters.push(Prisma.sql`a."entityId" = ${query.entityId}`);
    if (query.action !== undefined) filters.push(Prisma.sql`a.action = ${query.action}`);
    if (query.actorType !== undefined) filters.push(Prisma.sql`a."actorType"::text = ${query.actorType}`);
    if (query.from !== undefined) filters.push(Prisma.sql`a."createdAt" >= ${new Date(query.from)}`);
    if (query.to !== undefined) filters.push(Prisma.sql`a."createdAt" < ${new Date(query.to)}`);
    if (query.eventId !== undefined) {
      filters.push(Prisma.sql`(
        (a."entityType" = 'Event' AND a."entityId" = e.id) OR
        (a."entityType" = 'Reservation' AND EXISTS (
          SELECT 1 FROM "Reservation" r WHERE r.id = a."entityId" AND r."eventId" = e.id
        )) OR
        (a."entityType" = 'Registration' AND EXISTS (
          SELECT 1 FROM "Registration" r WHERE r.id = a."entityId" AND r."eventId" = e.id
        ))
      )`);
    } else if (actor.role !== 'ADMIN') {
      // A single DB statement checks live ownership. Neither actorId nor public visibility grants history.
      // Unknown/deleted entity types fail closed; only admins can read orphaned history.
      filters.push(Prisma.sql`(
        (a."entityType" = 'Event' AND EXISTS (
          SELECT 1 FROM "Event" e WHERE e.id = a."entityId" AND e."organizerId" = ${actor.id}
        )) OR
        (a."entityType" = 'Reservation' AND EXISTS (
          SELECT 1 FROM "Reservation" r JOIN "Event" e ON e.id = r."eventId"
          WHERE r.id = a."entityId" AND e."organizerId" = ${actor.id}
        )) OR
        (a."entityType" = 'Registration' AND EXISTS (
          SELECT 1 FROM "Registration" r JOIN "Event" e ON e.id = r."eventId"
          WHERE r.id = a."entityId" AND (e."organizerId" = ${actor.id} OR r."userId" = ${actor.id})
        ))
      )`);
    }
    const selection = Prisma.sql`
      SELECT a.*, u.name AS "actorName" FROM "AuditLog" a
      LEFT JOIN "User" u ON u.id = a."actorId"
      WHERE ${Prisma.join(filters, ' AND ')}
    `;
    const order = Prisma.sql`ORDER BY history."createdAt" DESC, history.id ASC`;
    let rows: AuditResult[];
    if (query.eventId !== undefined) {
      const owner = actor.role === 'ADMIN' ? Prisma.empty : Prisma.sql`AND e."organizerId" = ${actor.id}`;
      // Check access and load rows in one statement. The left join preserves an accessible empty event.
      const result = await this.prisma.$queryRaw<(AuditResult | { id: null })[]>(Prisma.sql`
        SELECT history.* FROM "Event" e
        LEFT JOIN LATERAL (${selection}) history ON TRUE
        WHERE e.id = ${query.eventId} ${owner}
        ${order}
      `);
      if (result.length === 0) throw new NotFoundException('Historie akce není dostupná.');
      rows = result.filter((row): row is AuditResult => row.id !== null);
    } else {
      rows = await this.prisma.$queryRaw<AuditResult[]>(Prisma.sql`
        SELECT history.* FROM (${selection}) history ${order}
      `);
    }
    return rows.map((row) => AuditLogSchema.parse({ ...row, createdAt: row.createdAt.toISOString() }));
  }
}
