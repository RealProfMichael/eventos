import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AiActionSchema, CreateAiActionSchema, type AiAction, type CreateAiAction } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { canManageEvent, canOrganize, canReadEvent } from '../../common/auth/policies';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ZodValidationPipe } from '../../common/zod';

@Injectable()
export class AiActionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Persist intent only. No domain writer, audit of execution, or notification runs here. */
  async propose(input: CreateAiAction, actor: AuthUser): Promise<AiAction> {
    const { operation } = new ZodValidationPipe(CreateAiActionSchema).transform(input);
    if (operation.kind !== 'REGISTER_FOR_EVENT' && !canOrganize(actor))
      throw new ForbiddenException('Na tuto akci nemáte oprávnění.');

    if (operation.kind === 'CREATE_RESERVATION') {
      const event = await this.prisma.event.findUnique({ where: { id: operation.input.eventId } });
      if (!event || !canManageEvent(actor, event.organizerId))
        throw new NotFoundException('Akce nenalezena.');
      if (
        !(await this.prisma.room.findUnique({ where: { id: operation.input.roomId }, select: { id: true } }))
      )
        throw new NotFoundException('Místnost nenalezena.');
    } else if (operation.kind === 'CANCEL_RESERVATION') {
      const reservation = await this.prisma.reservation.findUnique({
        where: { id: operation.reservationId },
        include: { event: { select: { organizerId: true } } },
      });
      if (!reservation || !canManageEvent(actor, reservation.event.organizerId))
        throw new NotFoundException('Rezervace nenalezena.');
    } else if (operation.kind === 'REGISTER_FOR_EVENT') {
      const event = await this.prisma.event.findUnique({
        where: { id: operation.eventId },
        include: { registrations: { where: { userId: actor.id }, select: { id: true } } },
      });
      if (!event || !canReadEvent(actor, event, event.registrations.length > 0))
        throw new NotFoundException('Akce nenalezena.');
    }

    // Eligibility/coverage/capacity can change at any time. A-21 must recheck everything at confirm.
    const saved = await this.prisma.aiAction.create({
      data: {
        userId: actor.id,
        status: 'PROPOSED',
        operation,
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    return AiActionSchema.parse({
      id: saved.id,
      status: saved.status,
      operation: saved.operation,
      expiresAt: saved.expiresAt.toISOString(),
    });
  }
}
