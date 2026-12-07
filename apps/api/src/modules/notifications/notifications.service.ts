import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationSchema, NotifyAttendeesSchema, type Notification } from '@eventos/shared';
import { randomUUID } from 'node:crypto';
import type { Notification as NotificationRow } from '@prisma/client';
import type { AuthUser } from '../../common/auth/decorators';
import { canManageEvent, canOrganize } from '../../common/auth/policies';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';
import { ZodValidationPipe } from '../../common/zod';

export const notificationDto = (row: NotificationRow): Notification =>
  NotificationSchema.parse({
    ...row,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  });

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: AuthUser) {
    return (
      await this.prisma.notification.findMany({
        where: { userId: actor.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      })
    ).map(notificationDto);
  }

  async markRead(id: string, actor: AuthUser) {
    // The ownership predicate is part of the UPDATE, including for admins.
    await this.prisma.notification.updateMany({
      where: { id, userId: actor.id, readAt: null },
      data: { readAt: new Date() },
    });
    const row = await this.prisma.notification.findFirst({ where: { id, userId: actor.id } });
    if (!row) throw new NotFoundException('Notifikace nenalezena');
    return notificationDto(row);
  }

  markAllRead(actor: AuthUser) {
    return this.prisma.notification
      .updateMany({ where: { userId: actor.id, readAt: null }, data: { readAt: new Date() } })
      .then(({ count }) => ({ updatedCount: count }));
  }

  async notify(eventId: string, message: string, actor: AuthUser, key?: string) {
    new ZodValidationPipe(NotifyAttendeesSchema).transform({ eventId, message });
    if (!canOrganize(actor)) throw new ForbiddenException('Na tuto akci nemáte oprávnění');
    if (key !== undefined && !/^[\w.-]{1,128}$/.test(key))
      throw new BadRequestException('Neplatný Idempotency-Key');
    const sourceKey = `notify:${actor.id}:${eventId}:${key ?? randomUUID()}`;
    return withResourceLocks(this.prisma, [`event:${eventId}`, `notification:${sourceKey}`], async (tx) => {
      const event = await tx.event.findUnique({
        where: { id: eventId },
        include: { registrations: { where: { status: { in: ['REGISTERED', 'WAITLISTED', 'ATTENDED'] } } } },
      });
      if (!event || !canManageEvent(actor, event.organizerId)) throw new NotFoundException('Akce nenalezena');
      const existing = await tx.notificationRequest.findUnique({ where: { sourceKey } });
      if (existing) {
        if (existing.message !== message)
          throw new ConflictException('Idempotency-Key již patří jiné zprávě');
        return { recipientCount: existing.recipientCount };
      }
      const recipients = [...new Set(event.registrations.map((row) => row.userId))].filter(
        (id) => id !== event.organizerId,
      );
      await tx.notification.createMany({
        data: recipients.map((userId) => ({
          userId,
          dedupeKey: sourceKey,
          type: 'event.message',
          title: `Zpráva: ${event.title}`,
          body: message,
          link: `/events/${event.id}`,
        })),
        skipDuplicates: true,
      });
      await tx.notificationRequest.create({
        data: { sourceKey, eventId, actorId: actor.id, message, recipientCount: recipients.length },
      });
      return { recipientCount: recipients.length };
    });
  }
}
