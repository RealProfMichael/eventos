import { Injectable } from '@nestjs/common';

/**
 * Historie změn.
 * TODO(WP-B-24): AuditService.record({actorId, actorType: USER|AI|SYSTEM, entityType, entityId, action, changes})
 *   - přijímá Prisma.TransactionClient; audit a hlavní změna musí commitnout společně
 *   - actorType=AI nastavuje server při provedení vlastního potvrzeného AiAction
 *   - nedůvěřovat klientské hlavičce X-Actor-Type; běžné REST/MCP volání má actorType USER
 */
@Injectable()
export class AuditService {}
