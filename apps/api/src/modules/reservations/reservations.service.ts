import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  CreateReservationSchema,
  CreateRoomBlockSchema,
  ReservationSchema,
  type CreateReservation,
  type CreateRoomBlock,
  type DomainEvent,
  type Reservation,
  type ReservationQuerySchema,
  type RoomBlock,
} from '@eventos/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/decorators';
import { canManageEvent, canManageRoomBlocks, canOrganize } from '../../common/auth/policies';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';
import { ZodValidationPipe } from '../../common/zod';
import { AvailabilityService } from '../availability/availability.service';
import { reservationWriteError } from './reservation-errors';

/**
 * Rezervace místností a blokace (výpadky).
 * Pravidlo: rezervace bez konfliktu se potvrdí automaticky, místnost s requiresApproval jde do PENDING
 * a schvaluje ji SPACE_MANAGER.
 *
 * TODO(WP-B-20): approve/reject, emit ReservationApproved/Rejected
 * TODO(WP-B-21): změna (PATCH) + alternatives, emit ReservationChanged
 */
@Injectable()
export class ReservationsService {
  private readonly logger = new Logger(ReservationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly events: EventEmitter2,
  ) {}

  async list(query: z.infer<typeof ReservationQuerySchema>, actor: AuthUser): Promise<Reservation[]> {
    // Full reservation notes/history belong to owners/admins; public occupancy is separately redacted.
    if (query.eventId) {
      const event = await this.prisma.event.findUnique({ where: { id: query.eventId } });
      if (!event || (actor.role !== 'ADMIN' && event.organizerId !== actor.id))
        throw new NotFoundException('Akce nenalezena.');
    }
    const rows = await this.prisma.reservation.findMany({
      where: {
        eventId: query.eventId,
        status: query.status,
        ...(actor.role !== 'ADMIN' || query.mine ? { event: { organizerId: actor.id } } : {}),
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toReservationDto);
  }

  async create(input: CreateReservation, actor: AuthUser): Promise<Reservation> {
    this.requireOrganizer(actor);
    const body = new ZodValidationPipe(CreateReservationSchema).transform(input);
    const outcome = await withResourceLocks(
      this.prisma,
      [`event:${body.eventId}`, `room:${body.roomId}`],
      async (tx) => {
        const event = await tx.event.findUnique({ where: { id: body.eventId } });
        if (!event || !canManageEvent(actor, event.organizerId))
          throw new NotFoundException('Akce nenalezena.');
        this.requireEditableEvent(event.status);
        if (new Date(body.startsAt).getTime() <= Date.now())
          throw new ConflictException('Rezervaci lze vytvořit jen pro budoucí termín.');
        if (
          await tx.reservation.count({
            where: { eventId: event.id, status: { in: ['PENDING', 'CONFIRMED'] } },
          })
        )
          throw new ConflictException('Akce už má aktivní rezervaci. Použijte změnu rezervace.');
        const registered = await tx.registration.count({
          where: { eventId: event.id, status: 'REGISTERED' },
        });
        if (registered > (event.capacityLimit ?? event.expectedAttendees))
          throw new ConflictException('Limit akce musí pojmout všechny již přihlášené účastníky.');
        const result = await this.availability.check(
          {
            roomId: body.roomId,
            startsAt: body.startsAt,
            endsAt: body.endsAt,
            expectedAttendees: Math.max(event.expectedAttendees, event.capacityLimit ?? 0, registered),
          },
          actor,
          tx,
        );
        if (!result.ok)
          throw new ConflictException({
            message: 'Místnost nelze pro daný termín rezervovat.',
            details: result,
          });
        // Re-read under the same room lock as availability and all STAG/operational writers.
        const room = await tx.room.findUniqueOrThrow({ where: { id: body.roomId } });
        const saved = await tx.reservation.create({
          data: {
            eventId: event.id,
            roomId: room.id,
            startsAt: new Date(body.startsAt),
            endsAt: new Date(body.endsAt),
            note: body.note,
            requestedById: actor.id,
            status: room.requiresApproval ? 'PENDING' : 'CONFIRMED',
          },
        });
        const reservation = toReservationDto(saved);
        await this.closeRegistration(tx, event, actor);
        return { reservation, event: await this.audit(tx, 'created', null, reservation, actor) };
      },
    ).catch(reservationWriteError);
    this.publish(outcome.event);
    return outcome.reservation;
  }

  async cancel(id: string, actor: AuthUser): Promise<Reservation> {
    this.requireOrganizer(actor);
    const hint = await this.prisma.reservation.findUnique({ where: { id } });
    if (!hint) throw new NotFoundException('Rezervace nenalezena.');
    const outcome = await withResourceLocks(
      this.prisma,
      [`event:${hint.eventId}`, `room:${hint.roomId}`],
      async (tx) => {
        const current = await tx.reservation.findUnique({ where: { id }, include: { event: true } });
        if (!current || !canManageEvent(actor, current.event.organizerId))
          throw new NotFoundException('Rezervace nenalezena.');
        if (current.roomId !== hint.roomId || current.eventId !== hint.eventId)
          throw new ConflictException('Rezervace se mezitím přesunula. Obnovte údaje a zkuste to znovu.');
        if (current.status === 'CANCELLED') return { reservation: toReservationDto(current) };
        this.requireEditableEvent(current.event.status);
        if (current.status === 'REJECTED' || current.endsAt.getTime() <= Date.now())
          throw new ConflictException('Historickou nebo zamítnutou rezervaci nelze zrušit.');
        const before = toReservationDto(current);
        const saved = await tx.reservation.update({ where: { id }, data: { status: 'CANCELLED' } });
        const reservation = toReservationDto(saved);
        await this.closeRegistration(tx, current.event, actor);
        return { reservation, event: await this.audit(tx, 'cancelled', before, reservation, actor) };
      },
    ).catch(reservationWriteError);
    if (outcome.event) this.publish(outcome.event);
    return outcome.reservation;
  }

  async listBlocks(): Promise<RoomBlock[]> {
    const rows = await this.prisma.roomBlock.findMany({ orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] });
    return rows.map(toBlockDto);
  }

  /** Blokace nic nemění na rezervacích, jen vrátí a oznámí ty, které se s ní překrývají (změnu řeší B-21). */
  /**
   * Výpadek: blokace smí překrýt existující rezervace. Ty zůstanou dohledatelné (nemění se, změnu řeší
   * B-21), ale přihlašování zasažených akcí se zavře a zapíše do auditu ve stejné transakci (UC5 *a).
   * Zámky místnosti i zasažených akcí se berou najednou ve stejném seřazeném pořadí jako zápisy rezervací.
   */
  async createBlock(input: CreateRoomBlock, actor: AuthUser) {
    this.requireBlockManager(actor);
    const body = new ZodValidationPipe(CreateRoomBlockSchema).transform(input);
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    const overlapping = {
      roomId: body.roomId,
      status: { in: ['PENDING', 'CONFIRMED'] as ('PENDING' | 'CONFIRMED')[] },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      // Odhad zasažených akcí před zamčením; pod zámky se ověří. Nová rezervace v místnosti potřebuje
      // zámek místnosti, takže se množina může změnit jen mezi odhadem a zamčením – pak to zkusíme znovu.
      const hinted = await this.prisma.reservation.findMany({
        where: overlapping,
        select: { eventId: true },
      });
      const lockedEventIds = new Set(hinted.map((row) => row.eventId));
      const outcome = await withResourceLocks(
        this.prisma,
        [`room:${body.roomId}`, ...[...lockedEventIds].map((eventId) => `event:${eventId}`)],
        async (tx) => {
          if (!(await tx.room.findUnique({ where: { id: body.roomId } })))
            throw new NotFoundException('Místnost nenalezena.');
          const affected = await tx.reservation.findMany({
            where: overlapping,
            select: { id: true, eventId: true },
            orderBy: { id: 'asc' },
          });
          if (affected.some((row) => !lockedEventIds.has(row.eventId))) return null;
          const saved = await tx.roomBlock.create({
            data: { roomId: body.roomId, startsAt, endsAt, reason: body.reason, createdById: actor.id },
          });
          const affectedReservationIds = affected.map((row) => row.id);
          const block = toBlockDto(saved);
          const audit = await tx.auditLog.create({
            data: {
              actorId: actor.id,
              actorType: 'USER',
              entityType: 'RoomBlock',
              entityId: block.id,
              action: 'created',
              changes: { block: { before: null, after: block }, affectedReservationIds },
            },
          });
          // Další přihlášky se po výpadku zastaví; odstranění blokace je samo znovu neotevře.
          const events = await tx.event.findMany({
            where: { id: { in: [...new Set(affected.map((row) => row.eventId))] }, registrationOpen: true },
            select: { id: true, registrationOpen: true },
            orderBy: { id: 'asc' },
          });
          for (const event of events) await this.closeRegistration(tx, event, actor);
          const domainEvent: DomainEvent<'room.blocked'> = {
            id: audit.id,
            name: 'room.blocked',
            occurredAt: audit.createdAt.toISOString(),
            payload: {
              actor: { userId: actor.id, type: 'USER', correlationId: randomUUID() },
              blockId: block.id,
              roomId: block.roomId,
              affectedReservationIds,
            },
          };
          return { id: block.id, affectedReservationIds, event: domainEvent };
        },
      ).catch(reservationWriteError);
      if (!outcome) continue;
      this.publish(outcome.event);
      return { id: outcome.id, affectedReservationIds: outcome.affectedReservationIds };
    }
    throw new ConflictException('Obsazenost místnosti se mezitím změnila. Zkuste blokaci vytvořit znovu.');
  }

  async deleteBlock(id: string, actor: AuthUser): Promise<{ deleted: true }> {
    this.requireBlockManager(actor);
    const hint = await this.prisma.roomBlock.findUnique({ where: { id } });
    if (!hint) throw new NotFoundException('Blokace nenalezena.');
    await withResourceLocks(this.prisma, [`room:${hint.roomId}`], async (tx) => {
      const current = await tx.roomBlock.findUnique({ where: { id } });
      if (!current) return; // už smazáno souběžným požadavkem
      await tx.roomBlock.delete({ where: { id } });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          actorType: 'USER',
          entityType: 'RoomBlock',
          entityId: id,
          action: 'deleted',
          changes: { block: { before: toBlockDto(current), after: null } },
        },
      });
    }).catch(reservationWriteError);
    return { deleted: true };
  }

  private requireBlockManager(actor: AuthUser) {
    if (!canManageRoomBlocks(actor)) throw new ForbiddenException('Na tuto akci nemáte oprávnění');
  }
  private requireOrganizer(actor: AuthUser) {
    if (!canOrganize(actor)) throw new ForbiddenException('Na tuto akci nemáte oprávnění');
  }

  private requireEditableEvent(status: string) {
    if (status === 'CANCELLED' || status === 'COMPLETED')
      throw new ConflictException('Ukončenou akci nelze měnit.');
  }

  private async closeRegistration(
    tx: Prisma.TransactionClient,
    event: { id: string; registrationOpen: boolean },
    actor: AuthUser,
  ) {
    if (!event.registrationOpen) return;
    await tx.event.update({ where: { id: event.id }, data: { registrationOpen: false } });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorType: 'USER',
        entityType: 'Event',
        entityId: event.id,
        action: 'updated',
        changes: { registrationOpen: { before: true, after: false } },
      },
    });
  }

  private async audit(
    tx: Prisma.TransactionClient,
    action: 'created' | 'cancelled',
    before: Reservation | null,
    after: Reservation,
    actor: AuthUser,
  ): Promise<DomainEvent<'reservation.created' | 'reservation.cancelled'>> {
    const changes = { reservation: { before, after } };
    const audit = await tx.auditLog.create({
      data: {
        actorId: actor.id,
        actorType: 'USER',
        entityType: 'Reservation',
        entityId: after.id,
        action,
        changes,
      },
    });
    return {
      id: audit.id,
      name: action === 'created' ? 'reservation.created' : 'reservation.cancelled',
      occurredAt: audit.createdAt.toISOString(),
      payload: {
        actor: { userId: actor.id, type: 'USER', correlationId: randomUUID() },
        reservationId: after.id,
        eventId: after.eventId,
        roomId: after.roomId,
        startsAt: after.startsAt,
        endsAt: after.endsAt,
        changes,
      },
    };
  }

  private publish(event: DomainEvent) {
    // The business transaction has committed. A listener failure must not undo it or return HTTP 500.
    // Durable notification delivery/retry remains B-23; this bus alone is not an outbox.
    try {
      void this.events.emitAsync(event.name, event).catch(() => {
        this.logger.warn('Odběratel rezervační události selhal po commitu.');
      });
    } catch {
      this.logger.warn('Odběratel rezervační události selhal po commitu.');
    }
  }
}

function toReservationDto(row: {
  id: string;
  eventId: string;
  roomId: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
  requestedById: string;
  decidedById: string | null;
  decidedAt: Date | null;
  note: string | null;
}): Reservation {
  return ReservationSchema.parse({
    id: row.id,
    eventId: row.eventId,
    roomId: row.roomId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    status: row.status,
    requestedById: row.requestedById,
    decidedById: row.decidedById,
    decidedAt: row.decidedAt?.toISOString() ?? null,
    note: row.note,
  });
}

function toBlockDto(row: {
  id: string;
  roomId: string;
  startsAt: Date;
  endsAt: Date;
  reason: string;
  createdById: string;
  createdAt: Date;
}): RoomBlock {
  return {
    id: row.id,
    roomId: row.roomId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    reason: row.reason,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}
