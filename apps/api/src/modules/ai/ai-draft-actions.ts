import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type AiAction as ActionRow } from '@prisma/client';
import { AiActionSchema, AiOperationSchema, type CreateEvent } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { canOrganize } from '../../common/auth/policies';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';
import { EventsService } from '../events/events.service';

function dto(row: ActionRow) {
  return AiActionSchema.parse({ ...row, expiresAt: row.expiresAt.toISOString() });
}

@Injectable()
export class AiDraftActions {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
  ) {}

  get enabled() {
    return process.env.AI_DRAFT_PROPOSALS_ENABLED === 'true';
  }

  async propose(user: AuthUser, input: CreateEvent) {
    if (!this.enabled || !canOrganize(user)) throw new ForbiddenException('Návrh konceptu není povolen.');
    return dto(
      await this.prisma.aiAction.create({
        data: {
          userId: user.id,
          operation: {
            kind: 'CREATE_EVENT',
            input: { ...input, registrationOpen: false },
          },
          expiresAt: new Date(Date.now() + 10 * 60_000),
        },
      }),
    );
  }

  async resolve(id: string, user: AuthUser, decision: 'confirm' | 'cancel') {
    if (!this.enabled) throw new NotFoundException('Návrh nebyl nalezen.');
    const result = await withResourceLocks(this.prisma, [`ai-action:${id}`], async (tx) => {
      const row = await tx.aiAction.findFirst({ where: { id, userId: user.id } });
      if (!row) throw new NotFoundException('Návrh nebyl nalezen.');
      if (row.status !== 'PROPOSED') return dto(row);
      if (row.expiresAt.getTime() <= Date.now()) {
        return dto(await tx.aiAction.update({ where: { id }, data: { status: 'EXPIRED' } }));
      }
      if (decision === 'cancel') {
        return dto(await tx.aiAction.update({ where: { id }, data: { status: 'CANCELLED' } }));
      }
      // Lock the current role through commit so a simultaneous role change cannot race approval.
      const [current] = await tx.$queryRaw<Pick<AuthUser, 'role'>[]>`
        SELECT role FROM "User" WHERE id = ${user.id} FOR UPDATE
      `;
      if (!current || !canOrganize({ ...user, role: current.role })) {
        throw new ForbiddenException('Už nemáte oprávnění vytvořit koncept.');
      }
      const operation = AiOperationSchema.parse(row.operation);
      if (operation.kind !== 'CREATE_EVENT') throw new ConflictException('Tento typ návrhu není dostupný.');
      await tx.aiAction.update({ where: { id }, data: { status: 'EXECUTED' } });
      const event = await this.events.createInTransaction(
        tx,
        operation.input,
        { ...user, role: current.role },
        { type: 'AI', userId: user.id, actionId: id },
      );
      return dto(
        await tx.aiAction.update({
          where: { id },
          data: { result: { eventId: event.id } satisfies Prisma.InputJsonObject },
        }),
      );
    });
    return result;
  }
}
