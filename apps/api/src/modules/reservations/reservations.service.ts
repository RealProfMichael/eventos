import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  ChangeReservationSchema,
  CreateReservationSchema,
  CreateRoomBlockSchema,
  ReservationSchema,
  ReservationApprovalItemSchema,
  TimeRangeSchema,
  sameReservationSlot,
  type ChangeReservation,
  type CreateReservation,
  type DecideReservation,
  type CreateRoomBlock,
  type DomainEvent,
  type Reservation,
  type ReservationQuerySchema,
  type RoomBlock,
} from '@eventos/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/decorators';
import {
  canDecideReservation,
  canManageEvent,
  canManageRoomBlocks,
  canOrganize,
} from '../../common/auth/policies';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';
import { isRoomAvailableInCatalog, requiresRoomApproval } from '../catalog/room-policy';
import { ZodValidationPipe } from '../../common/zod';
import { AvailabilityService } from '../availability/availability.service';
import { evaluateRoomConflicts } from '../availability/availability.engine';
import { readReservationAlternatives } from './reservation-alternatives';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { reservationWriteError } from './reservation-errors';
import { persistDomainNotifications } from '../notifications/notification-writer';

type ReservationAuditAction = 'created' | 'cancelled' | 'approved' | 'rejected' | 'changed';
type ReservationMessage = DomainEvent<`reservation.${ReservationAuditAction}`>;

/**
 * Rezervace místností a blokace (výpadky).
 * Pravidlo: rezervace bez konfliktu se potvrdí automaticky, místnost s requiresApproval jde do PENDING
 * a schvaluje ji SPACE_MANAGER.
 */
@Injectable()
export class ReservationsService {
  private readonly logger = new Logger(ReservationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly events: EventEmitter2,
    private readonly auditService: AuditService,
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
      (tx) => this.createInTransaction(tx, body, actor),
    ).catch(reservationWriteError);
    this.publish(outcome.event);
    return outcome.reservation;
  }

  /** Caller holds the event and room locks through the transaction and publishes after commit. */
  async createInTransaction(
    tx: Prisma.TransactionClient,
    body: CreateReservation,
    actor: AuthUser,
    auditActor: AuditActor = actor,
  ) {
    this.requireOrganizer(actor);
    const event = await tx.event.findUnique({ where: { id: body.eventId } });
    if (!event || !canManageEvent(actor, event.organizerId)) throw new NotFoundException('Akce nenalezena.');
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
      where: {
        eventId: event.id,
        userId: { not: event.organizerId },
        status: { in: ['REGISTERED', 'ATTENDED'] },
      },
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
        status: requiresRoomApproval(room) ? 'PENDING' : 'CONFIRMED',
      },
    });
    const reservation = toReservationDto(saved);
    await this.closeRegistration(tx, event, actor, auditActor);
    return {
      reservation,
      event: await this.audit(tx, 'created', null, reservation, actor, undefined, auditActor),
    };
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

  async alternatives(id: string, actor: AuthUser) {
    this.requireOrganizer(actor);
    return this.prisma.$transaction(
      async (tx) => {
        const current = await this.editableReservation(tx, id, actor);
        const minCapacity = await this.requiredCapacity(tx, current.event);
        return readReservationAlternatives(tx, toReservationDto(current), minCapacity);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async change(id: string, input: ChangeReservation, actor: AuthUser): Promise<Reservation> {
    this.requireOrganizer(actor);
    const body = new ZodValidationPipe(ChangeReservationSchema).transform(input);
    const hint = await this.editableReservation(this.prisma, id, actor);
    const outcome = await withResourceLocks(
      this.prisma,
      [`event:${hint.eventId}`, `room:${hint.roomId}`, `room:${body.roomId ?? hint.roomId}`],
      async (tx) => {
        const current = await this.editableReservation(tx, id, actor);
        const before = toReservationDto(current);
        if (
          current.roomId !== hint.roomId ||
          current.updatedAt.getTime() !== hint.updatedAt.getTime() ||
          (body.expectedSlot && !sameReservationSlot(body.expectedSlot, before))
        )
          throw new ConflictException('Rezervace se mezitím změnila. Obnovte údaje a zkuste to znovu.');
        const range = new ZodValidationPipe(TimeRangeSchema).transform({
          startsAt: body.startsAt ?? before.startsAt,
          endsAt: body.endsAt ?? before.endsAt,
        });
        const startsAt = new Date(range.startsAt);
        const endsAt = new Date(range.endsAt);
        const roomId = body.roomId ?? current.roomId;
        const note = body.note ?? current.note;
        const moved = !sameReservationSlot(before, { roomId, ...range });
        if (!moved && note === current.note) return { reservation: before };
        let status = current.status;
        if (moved) {
          if (startsAt.getTime() <= Date.now())
            throw new ConflictException('Nový termín musí být v budoucnosti.');
          const expectedAttendees = await this.requiredCapacity(tx, current.event);
          const result = await evaluateRoomConflicts(tx, {
            ...range,
            roomId,
            ignoreReservationId: id,
            expectedAttendees,
          });
          if (!result.ok) {
            const alternatives = await readReservationAlternatives(tx, before, expectedAttendees);
            throw new ConflictException({
              message: 'Přesun se nepodařil. Původní rezervace zůstala zachována.',
              details: { ...result, alternatives },
            });
          }
          const room = await tx.room.findUniqueOrThrow({ where: { id: roomId } });
          status = requiresRoomApproval(room) ? 'PENDING' : 'CONFIRMED';
          if (status === 'PENDING') await this.closeRegistration(tx, current.event, actor);
        }
        const saved = await tx.reservation.update({
          where: { id },
          data: {
            note,
            ...(moved ? { roomId, startsAt, endsAt, status, decidedAt: null, decidedById: null } : {}),
          },
        });
        const reservation = toReservationDto(saved);
        const event = await this.audit(tx, 'changed', before, reservation, actor);
        return { reservation, event: moved ? event : undefined };
      },
    ).catch(reservationWriteError);
    if (outcome.event) this.publish(outcome.event);
    return outcome.reservation;
  }

  private async editableReservation(tx: Prisma.TransactionClient, id: string, actor: AuthUser) {
    const reservation = await tx.reservation.findUnique({ where: { id }, include: { event: true } });
    if (!reservation) throw new NotFoundException('Rezervace nenalezena.');
    if (!canManageEvent(actor, reservation.event.organizerId))
      throw new ForbiddenException('Měnit lze pouze vlastní rezervace.');
    this.requireEditableEvent(reservation.event.status);
    if (!['PENDING', 'CONFIRMED'].includes(reservation.status) || reservation.endsAt.getTime() <= Date.now())
      throw new ConflictException('Změnit lze jen stále platnou rezervaci.');
    return reservation;
  }

  private async requiredCapacity(
    tx: Prisma.TransactionClient,
    event: { id: string; organizerId: string; expectedAttendees: number; capacityLimit: number | null },
  ) {
    const registered = await tx.registration.count({
      where: {
        eventId: event.id,
        userId: { not: event.organizerId },
        status: { in: ['REGISTERED', 'ATTENDED'] },
      },
    });
    return Math.max(event.expectedAttendees, event.capacityLimit ?? 0, registered);
  }

  async approvalQueue(actor: AuthUser) {
    this.requireDecider(actor);
    const rows = await this.prisma.reservation.findMany({
      where: { status: 'PENDING', event: { status: { in: ['DRAFT', 'PUBLISHED'] } } },
      include: { event: { select: { expectedAttendees: true, capacityLimit: true, organizerId: true } } },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) =>
      ReservationApprovalItemSchema.parse({
        ...toReservationDto(row),
        requiredCapacity: Math.max(row.event.expectedAttendees, row.event.capacityLimit ?? 0),
        canApprove: row.requestedById !== actor.id && row.event.organizerId !== actor.id,
      }),
    );
  }

  async decide(id: string, action: 'approved' | 'rejected', input: DecideReservation, actor: AuthUser) {
    this.requireDecider(actor);
    const hint = await this.prisma.reservation.findUnique({ where: { id } });
    if (!hint) throw new NotFoundException('Rezervace nenalezena.');
    const status = action === 'approved' ? 'CONFIRMED' : 'REJECTED';
    const outcome = await withResourceLocks(
      this.prisma,
      [`event:${hint.eventId}`, `room:${hint.roomId}`],
      async (tx) => {
        const current = await tx.reservation.findUnique({ where: { id }, include: { event: true } });
        if (!current) throw new NotFoundException('Rezervace nenalezena.');
        const before = toReservationDto(current);
        if (
          current.roomId !== hint.roomId ||
          current.eventId !== hint.eventId ||
          current.startsAt.getTime() !== hint.startsAt.getTime() ||
          current.endsAt.getTime() !== hint.endsAt.getTime() ||
          (input.expectedSlot && !sameReservationSlot(input.expectedSlot, before))
        )
          throw new ConflictException('Rezervace se mezitím přesunula. Obnovte údaje a zkuste to znovu.');
        const redact = (reservation: Reservation) =>
          canManageEvent(actor, current.event.organizerId) ? reservation : { ...reservation, note: null };
        if (current.status === status && current.decidedAt)
          return { reservation: redact(toReservationDto(current)) };
        this.requireEditableEvent(current.event.status);
        if (current.status !== 'PENDING')
          throw new ConflictException('Rozhodnout lze pouze čekající rezervaci.');
        if (action === 'approved') {
          if (current.requestedById === actor.id || current.event.organizerId === actor.id)
            throw new ForbiddenException('Vlastní žádost musí schválit jiný správce.');
          await this.verifyApproval(tx, current);
        }
        const saved = await tx.reservation.update({
          where: { id },
          data: { status, decidedAt: new Date(), decidedById: actor.id },
        });
        const after = toReservationDto(saved);
        const event = await this.audit(tx, action, before, after, actor, input.reason);
        return { reservation: redact(after), event };
      },
    ).catch(reservationWriteError);
    if (outcome.event) this.publish(outcome.event);
    return outcome.reservation;
  }

  private async verifyApproval(
    tx: Prisma.TransactionClient,
    current: {
      id: string;
      eventId: string;
      roomId: string;
      startsAt: Date;
      endsAt: Date;
      event: { organizerId: string; expectedAttendees: number; capacityLimit: number | null };
    },
  ) {
    if (current.startsAt.getTime() <= Date.now())
      throw new ConflictException('Schválit lze pouze budoucí rezervaci.');
    const registered = await tx.registration.count({
      where: {
        eventId: current.eventId,
        userId: { not: current.event.organizerId },
        status: { in: ['REGISTERED', 'ATTENDED'] },
      },
    });
    const { expectedAttendees, capacityLimit } = current.event;
    if (registered > (capacityLimit ?? expectedAttendees))
      throw new ConflictException('Limit akce musí pojmout všechny již přihlášené účastníky.');
    // The decision is authorized above and ignores only the very reservation being approved.
    const result = await evaluateRoomConflicts(tx, {
      roomId: current.roomId,
      startsAt: current.startsAt.toISOString(),
      endsAt: current.endsAt.toISOString(),
      expectedAttendees: Math.max(expectedAttendees, capacityLimit ?? 0, registered),
      ignoreReservationId: current.id,
    });
    if (!result.ok)
      throw new ConflictException({ message: 'Rezervaci nelze schválit pro daný termín.', details: result });
  }

  private requireDecider(actor: AuthUser) {
    if (!canDecideReservation(actor))
      throw new ForbiddenException('Rezervace může rozhodnout jen správce prostor nebo administrátor.');
  }

  async listBlocks(roomId?: string): Promise<RoomBlock[]> {
    const rows = await this.prisma.roomBlock.findMany({
      where: { roomId },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toBlockDto);
  }

  async createBlock(input: CreateRoomBlock, actor: AuthUser) {
    this.requireBlockManager(actor);
    const body = new ZodValidationPipe(CreateRoomBlockSchema).transform(input);
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    if (endsAt.getTime() <= Date.now())
      throw new ConflictException('Blokace musí zasahovat do budoucího termínu.');
    const overlap = {
      roomId: body.roomId,
      status: { in: ['PENDING', 'CONFIRMED'] },
      startsAt: { lt: endsAt },
      endsAt: { gt: new Date(Math.max(startsAt.getTime(), Date.now())) },
    } satisfies Prisma.ReservationWhereInput;
    for (let attempt = 0; attempt < 3; attempt++) {
      const hints = await this.prisma.reservation.findMany({ where: overlap, select: { eventId: true } });
      const eventIds = new Set(hints.map(({ eventId }) => eventId));
      const outcome = await withResourceLocks(
        this.prisma,
        [`room:${body.roomId}`, ...[...eventIds].map((id) => `event:${id}`)],
        async (tx) => {
          const room = await tx.room.findUnique({ where: { id: body.roomId } });
          if (!room) throw new NotFoundException('Místnost nenalezena.');
          if (!isRoomAvailableInCatalog(room))
            throw new ConflictException('Blokovat lze pouze aktivní místnost.');
          const affected = await tx.reservation.findMany({
            where: overlap,
            select: { id: true, event: { select: { id: true, registrationOpen: true } } },
            orderBy: { id: 'asc' },
          });
          // Take event locks before room locks, even when a reservation appeared while taking the locks.
          if (affected.some(({ event }) => !eventIds.has(event.id))) return null;
          const saved = await tx.roomBlock.create({
            data: { roomId: body.roomId, startsAt, endsAt, reason: body.reason, createdById: actor.id },
          });
          const affectedEvents = new Map(affected.map(({ event }) => [event.id, event]));
          for (const event of affectedEvents.values()) await this.closeRegistration(tx, event, actor);
          const affectedReservationIds = affected.map(({ id }) => id);
          const block = toBlockDto(saved);
          const audit = await this.auditService.record(tx, actor, {
            entityType: 'RoomBlock',
            entityId: block.id,
            action: 'created',
            changes: { block: { before: null, after: block }, affectedReservationIds },
          });
          const event: DomainEvent<'room.blocked'> = {
            id: audit.id,
            name: 'room.blocked',
            occurredAt: audit.createdAt.toISOString(),
            payload: {
              actor: { userId: actor.id, name: actor.name, type: 'USER', correlationId: randomUUID() },
              blockId: block.id,
              roomId: block.roomId,
              affectedReservationIds,
            },
          };
          await persistDomainNotifications(tx, event);
          return { id: block.id, affectedReservationIds, event };
        },
      ).catch(reservationWriteError);
      if (outcome) {
        this.publish(outcome.event);
        return { id: outcome.id, affectedReservationIds: outcome.affectedReservationIds };
      }
    }
    throw new ConflictException('Rezervace místnosti se právě mění. Zkuste blokaci znovu.');
  }

  async deleteBlock(id: string, actor: AuthUser): Promise<{ deleted: true }> {
    this.requireBlockManager(actor);
    const hint = await this.prisma.roomBlock.findUnique({ where: { id } });
    if (!hint) throw new NotFoundException('Blokace nenalezena.');
    await withResourceLocks(this.prisma, [`room:${hint.roomId}`], async (tx) => {
      const current = await tx.roomBlock.findUnique({ where: { id } });
      if (!current) return; // už smazáno souběžným požadavkem
      await tx.roomBlock.delete({ where: { id } });
      await this.auditService.record(tx, actor, {
        entityType: 'RoomBlock',
        entityId: id,
        action: 'deleted',
        changes: { block: { before: toBlockDto(current), after: null } },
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
    auditActor: AuditActor = actor,
  ) {
    if (!event.registrationOpen) return;
    await tx.event.update({ where: { id: event.id }, data: { registrationOpen: false } });
    await this.auditService.record(tx, auditActor, {
      entityType: 'Event',
      entityId: event.id,
      action: 'updated',
      changes: { registrationOpen: { before: true, after: false } },
    });
  }

  private async audit(
    tx: Prisma.TransactionClient,
    action: ReservationAuditAction,
    before: Reservation | null,
    after: Reservation,
    actor: AuthUser,
    reason?: string,
    auditActor: AuditActor = actor,
  ): Promise<ReservationMessage> {
    const changes = {
      reservation: { before, after },
      ...(reason ? { reason: { before: null, after: reason } } : {}),
    };
    const audit = await this.auditService.record(tx, auditActor, {
      entityType: 'Reservation',
      entityId: after.id,
      action,
      changes,
    });
    const message: ReservationMessage = {
      id: audit.id,
      name: `reservation.${action}`,
      occurredAt: audit.createdAt.toISOString(),
      payload: {
        actor: {
          userId: actor.id,
          name: actor.name,
          type: 'type' in auditActor && auditActor.type === 'AI' ? 'AI' : 'USER',
          correlationId: randomUUID(),
        },
        reservationId: after.id,
        eventId: after.eventId,
        roomId: after.roomId,
        startsAt: after.startsAt,
        endsAt: after.endsAt,
        changes:
          action === 'approved' || action === 'rejected'
            ? { status: { before: before?.status ?? null, after: after.status } }
            : changes,
      },
    };
    if (action !== 'changed' || (before && !sameReservationSlot(before, after)))
      await persistDomainNotifications(tx, message);
    return message;
  }

  publish(event: DomainEvent) {
    // The business transaction has committed. A listener failure must not undo it or return HTTP 500.
    // Notifications are already durable in the source transaction; the bus only wakes delivery.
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
