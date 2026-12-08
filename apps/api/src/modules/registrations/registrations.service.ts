import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Prisma, type Registration as RegistrationRow } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { type DomainEvent, type Registration } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { canReadEvent, canReadEventParticipants } from '../../common/auth/policies';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';
import { AuditService } from '../audit/audit.service';
import { persistDomainNotifications } from '../notifications/notification-writer';

const include = { registrations: true, reservations: true } satisfies Prisma.EventInclude;
type LoadedEvent = Prisma.EventGetPayload<{ include: typeof include }>;
type RegistrationEvent = DomainEvent<'registration.created' | 'registration.cancelled'>;
const order = [{ createdAt: 'asc' }, { id: 'asc' }] satisfies Prisma.RegistrationOrderByWithRelationInput[];

@Injectable()
export class RegistrationsService {
  private readonly logger = new Logger(RegistrationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly bus: EventEmitter2,
  ) {}

  async list(eventId: string, actor: AuthUser): Promise<Registration[]> {
    // One query: never expose participant identifiers or the existence of a foreign draft.
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: { registrations: { orderBy: order } },
    });
    if (!event || !canReadEventParticipants(actor, event.organizerId)) throw missing();
    return event.registrations.filter((row) => row.userId !== event.organizerId).map(toRegistrationDto);
  }

  async register(eventId: string, actor: AuthUser): Promise<Registration> {
    const outcome = await withResourceLocks(this.prisma, [`event:${eventId}`], async (tx) => {
      const event = await this.read(tx, eventId, actor);
      if (event.organizerId === actor.id)
        throw new ConflictException('Pořadatel je součástí akce bez přihlášky.');
      this.requirePublished(event);
      this.requireFutureReservation(event);
      if (!event.registrationOpen) throw new ConflictException('Přihlašování je zavřené.');
      const current = event.registrations.find((row) => row.userId === actor.id);
      if (current && current.status !== 'CANCELLED')
        return { registration: toRegistrationDto(current), messages: [] };

      // Capacity increases must not let a newcomer overtake an existing waiter.
      const messages = await this.promote(tx, event, actor);
      const occupied = event.registrations.filter(
        (row) => row.userId !== event.organizerId && isOccupied(row),
      ).length;
      const status = occupied < capacity(event) ? 'REGISTERED' : 'WAITLISTED';
      // PostgreSQL now() is the transaction start, potentially BEFORE waiting for the lock.
      // Allocate the queue timestamp after locking and strictly after previous entries.
      const createdAt = new Date(
        event.registrations.reduce(
          (latest, row) => Math.max(latest, row.createdAt.getTime() + 1),
          Date.now(),
        ),
      );
      const saved = current
        ? await tx.registration.update({ where: { id: current.id }, data: { status, createdAt } })
        : await tx.registration.create({ data: { eventId, userId: actor.id, status, createdAt } });
      messages.push(await this.record(tx, 'created', current ?? null, saved, actor));
      return { registration: toRegistrationDto(saved), messages };
    });
    this.publish(outcome.messages);
    return outcome.registration;
  }

  async unregister(eventId: string, actor: AuthUser): Promise<Registration> {
    const outcome = await withResourceLocks(this.prisma, [`event:${eventId}`], async (tx) => {
      const event = await this.read(tx, eventId, actor, true);
      const current = event.registrations.find((row) => row.userId === actor.id);
      if (!current) throw missingRegistration();
      if (current.status === 'CANCELLED') return { registration: toRegistrationDto(current), messages: [] };
      this.requirePublished(event);
      if (current.status === 'ATTENDED') throw new ConflictException('Zaznamenanou účast nelze odhlásit.');
      const saved = await tx.registration.update({
        where: { id: current.id },
        data: { status: 'CANCELLED' },
      });
      const messages = [await this.record(tx, 'cancelled', current, saved, actor)];
      Object.assign(current, saved);
      // Closing admissions does not prevent withdrawal or promotion of existing waiters.
      // A missing/started reservation must not create new confirmed attendance.
      if (hasFutureReservation(event)) messages.push(...(await this.promote(tx, event, actor)));
      return { registration: toRegistrationDto(saved), messages };
    });
    this.publish(outcome.messages);
    return outcome.registration;
  }

  private async read(tx: Prisma.TransactionClient, eventId: string, actor: AuthUser, withdrawing = false) {
    const event = await tx.event.findUnique({ where: { id: eventId }, include });
    const isParticipant = event?.registrations.some((row) => row.userId === actor.id) ?? false;
    if (
      !event ||
      (!canReadEvent(actor, event, isParticipant) && !(withdrawing && event.audienceGroupId && isParticipant))
    )
      throw missing();
    return event;
  }

  private requirePublished(event: LoadedEvent) {
    if (event.status !== 'PUBLISHED')
      throw new ConflictException('Přihlášky lze měnit jen u publikované akce.');
  }

  private requireFutureReservation(event: LoadedEvent) {
    if (!hasFutureReservation(event))
      throw new ConflictException('Přihlášení vyžaduje právě jednu budoucí potvrzenou rezervaci.');
  }

  private async promote(tx: Prisma.TransactionClient, event: LoadedEvent, actor: AuthUser) {
    const participants = event.registrations.filter((row) => row.userId !== event.organizerId);
    const vacancies = Math.max(0, capacity(event) - participants.filter(isOccupied).length);
    if (!vacancies) return [];
    const queue = participants.filter((row) => row.status === 'WAITLISTED');
    const eligible =
      event.audienceGroupId && queue.length
        ? new Set(
            (
              await tx.eventGroupMember.findMany({
                where: { groupId: event.audienceGroupId, userId: { in: queue.map(({ userId }) => userId) } },
                select: { userId: true },
              })
            ).map(({ userId }) => userId),
          )
        : null;
    const waiting = queue
      .filter((row) => !eligible || eligible.has(row.userId))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      .slice(0, vacancies);
    const messages: RegistrationEvent[] = [];
    for (const before of waiting) {
      const after = await tx.registration.update({
        where: { id: before.id },
        data: { status: 'REGISTERED' },
      });
      messages.push(await this.record(tx, 'promoted', before, after, actor));
      Object.assign(before, after);
    }
    return messages;
  }

  private async record(
    tx: Prisma.TransactionClient,
    action: 'created' | 'cancelled' | 'promoted',
    before: RegistrationRow | null,
    after: RegistrationRow,
    actor: AuthUser,
  ): Promise<RegistrationEvent> {
    const log = await this.audit.record(tx, actor, {
      entityType: 'Registration',
      entityId: after.id,
      action,
      changes: {
        registration: { before: before ? toRegistrationDto(before) : null, after: toRegistrationDto(after) },
      },
    });
    const message: RegistrationEvent = {
      id: log.id,
      name: action === 'cancelled' ? 'registration.cancelled' : 'registration.created',
      occurredAt: log.createdAt.toISOString(),
      payload: {
        actor: { userId: actor.id, name: actor.name, type: 'USER', correlationId: randomUUID() },
        eventId: after.eventId,
        registrationId: after.id,
        userId: after.userId,
      },
    };
    await persistDomainNotifications(tx, message);
    return message;
  }

  private publish(messages: RegistrationEvent[]) {
    for (const message of messages) {
      try {
        void this.bus
          .emitAsync(message.name, message)
          .catch(() => this.logger.warn('Odběratel přihlášky selhal po commitu.'));
      } catch {
        this.logger.warn('Odběratel přihlášky selhal po commitu.');
      }
    }
  }
}

function capacity(event: LoadedEvent) {
  return event.capacityLimit ?? event.expectedAttendees;
}
function isOccupied(row: RegistrationRow) {
  return row.status === 'REGISTERED' || row.status === 'ATTENDED';
}
function hasFutureReservation(event: LoadedEvent) {
  const active = event.reservations.filter((row) => row.status === 'PENDING' || row.status === 'CONFIRMED');
  return active.length === 1 && active[0].status === 'CONFIRMED' && active[0].startsAt.getTime() > Date.now();
}
function missing() {
  return new NotFoundException('Akce nenalezena.');
}
function missingRegistration() {
  return new NotFoundException('Přihláška nenalezena.');
}
function toRegistrationDto(row: RegistrationRow): Registration {
  return {
    id: row.id,
    eventId: row.eventId,
    userId: row.userId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}
