import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  CreateReservationSchema,
  ReservationSchema,
  type CreateReservation,
  type DomainEvent,
  type Reservation,
  type ReservationQuerySchema,
} from '@eventos/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/decorators';
import { canManageEvent, canOrganize } from '../../common/auth/policies';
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
 * TODO(WP-B-22): room blocks, detekce zasažených rezervací, emit RoomBlocked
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
    // requestedByMe is the caller as requester, including a request an admin made on someone else's event.
    // mine stays "reservations of events I organize" and is not the same question.
    const requestedByMe = query.requestedByMe === true;
    if (query.eventId && !requestedByMe) {
      const event = await this.prisma.event.findUnique({ where: { id: query.eventId } });
      if (!event || (actor.role !== 'ADMIN' && event.organizerId !== actor.id))
        throw new NotFoundException('Akce nenalezena.');
    }
    const rows = await this.prisma.reservation.findMany({
      where: {
        eventId: query.eventId,
        status: query.status,
        ...(requestedByMe
          ? { requestedById: actor.id }
          : actor.role !== 'ADMIN' || query.mine
            ? { event: { organizerId: actor.id } }
            : {}),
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
