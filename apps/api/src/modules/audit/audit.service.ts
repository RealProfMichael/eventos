import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ActorType } from '@eventos/shared';

export interface AuditEntry {
  actorId: string | null;
  actorType: ActorType;
  entityType: string;
  entityId: string;
  action: string;
  changes: Prisma.InputJsonValue;
}

/**
 * Zápis historie ve stejné transakci jako zdrojová změna.
 * TODO(WP-B-24): GET /audit, zákaz úniku cizí historie a zákaz podvržení actorType hlavičkou.
 * actorType AI smí nastavit jen server při potvrzeném AiAction, ne tento obecný zápis z REST.
 */
@Injectable()
export class AuditService {
  record(tx: Prisma.TransactionClient, entry: AuditEntry) {
    return tx.auditLog.create({ data: entry });
  }
}
