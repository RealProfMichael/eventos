import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  ChangeReservationSchema,
  CreateReservationSchema,
  ReservationChangeConflictSchema,
  ReservationSchema,
  TimeRangeSchema,
  type ChangeReservation,
  type ConflictCheckResult,
  type CreateReservation,
  type DomainEvent,
  type Reservation,
  type ReservationAlternative,
  type ReservationQuerySchema,
} from '@eventos/shared';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth/decorators';
import { canDecideReservation, canManageEvent, canOrganize } from '../../common/auth/policies';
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

  /**
   * B-21: změna místnosti, času nebo poznámky aktivní budoucí rezervace. Přesun se ověřuje stejně jako
   * vytvoření (pod zámky akce, původní i nové místnosti) a znovu určí stav podle requiresApproval.
   */
  async change(id: string, input: ChangeReservation, actor: AuthUser): Promise<Reservation> {
    this.requireOrganizer(actor);
    const body = new ZodValidationPipe(ChangeReservationSchema).transform(input);
    const hint = await this.prisma.reservation.findUnique({ where: { id } });
    if (!hint) throw new NotFoundException('Rezervace nenalezena.');
    const targetRoomId = body.roomId ?? hint.roomId;
    const outcome = await this.lockedChange(id, hint, targetRoomId, body, actor).catch(
      async (error: unknown) => {
        // UC5 6a: cíl je obsazený → 409 s novými ověřenými alternativami; rezervace zůstává beze změny.
        if (error instanceof ReservationMoveConflict) throw await this.moveConflict(id, error.result);
        throw error;
      },
    );
    if (outcome.event) this.publish(outcome.event);
    return outcome.reservation;
  }

  private lockedChange(
    id: string,
    hint: { eventId: string; roomId: string },
    targetRoomId: string,
    body: ChangeReservation,
    actor: AuthUser,
  ) {
    return withResourceLocks(
      this.prisma,
      [`event:${hint.eventId}`, `room:${hint.roomId}`, `room:${targetRoomId}`],
      async (tx) => {
        const current = await tx.reservation.findUnique({ where: { id }, include: { event: true } });
        if (!current || !canManageEvent(actor, current.event.organizerId))
          throw new NotFoundException('Rezervace nenalezena.');
        if (current.roomId !== hint.roomId || current.eventId !== hint.eventId)
          throw new ConflictException('Rezervace se mezitím přesunula. Obnovte údaje a zkuste to znovu.');
        this.requireEditableEvent(current.event.status);
        if (current.status !== 'PENDING' && current.status !== 'CONFIRMED')
          throw new ConflictException('Změnit lze jen čekající nebo potvrzenou rezervaci.');
        if (current.startsAt.getTime() <= Date.now())
          throw new ConflictException('Probíhající nebo minulou rezervaci nelze měnit.');
        const before = toReservationDto(current);
        const merged = this.mergedInterval(before, body);
        const moved =
          targetRoomId !== current.roomId ||
          merged.startsAt !== before.startsAt ||
          merged.endsAt !== before.endsAt;
        const noteChanged = body.note !== undefined && body.note !== current.note;
        if (!moved && !noteChanged) return { reservation: before };

        let status = current.status;
        if (moved) {
          if (new Date(merged.startsAt).getTime() <= Date.now())
            throw new ConflictException('Rezervaci lze přesunout jen na budoucí termín.');
          const registered = await tx.registration.count({
            where: { eventId: current.eventId, status: 'REGISTERED' },
          });
          const { expectedAttendees, capacityLimit } = current.event;
          const result = await this.availability.check(
            {
              roomId: targetRoomId,
              startsAt: merged.startsAt,
              endsAt: merged.endsAt,
              expectedAttendees: Math.max(expectedAttendees, capacityLimit ?? 0, registered),
              ignoreReservationId: current.id,
            },
            actor,
            tx,
          );
          if (!result.ok) throw new ReservationMoveConflict(result);
          const room = await tx.room.findUniqueOrThrow({ where: { id: targetRoomId } });
          status = room.requiresApproval ? 'PENDING' : 'CONFIRMED';
        }
        const saved = await tx.reservation.update({
          where: { id },
          data: {
            ...(moved
              ? {
                  roomId: targetRoomId,
                  startsAt: new Date(merged.startsAt),
                  endsAt: new Date(merged.endsAt),
                  status,
                  // Přesun je nová žádost: předchozí rozhodnutí správce už neplatí.
                  decidedAt: null,
                  decidedById: null,
                }
              : {}),
            ...(noteChanged ? { note: body.note } : {}),
          },
        });
        const reservation = toReservationDto(saved);
        // Stejně jako vytvoření a zrušení: přesun prostoru zavře případné přihlašování.
        if (moved) await this.closeRegistration(tx, current.event, actor);
        return { reservation, event: await this.audit(tx, 'changed', before, reservation, actor) };
      },
    ).catch(reservationWriteError);
  }

  /** 409 pro kolizi při přesunu: důvody + čerstvé alternativy (výpočet mimo zámky, nad aktuálním stavem). */
  private async moveConflict(id: string, result: ConflictCheckResult) {
    let alternatives: Awaited<ReturnType<ReservationsService['computeAlternatives']>> = [];
    try {
      const current = await this.prisma.reservation.findUnique({ where: { id }, include: { event: true } });
      if (current) alternatives = await this.computeAlternatives(current);
    } catch (error) {
      // Nabídka je pomůcka; její selhání nesmí zakrýt skutečný důvod odmítnutí změny.
      this.logger.warn(`Alternativy po kolizi změny se nepodařilo spočítat: ${String(error)}`);
    }
    return new ConflictException({
      message: 'Rezervaci nelze přesunout na zvolenou místnost a termín.',
      details: ReservationChangeConflictSchema.parse({ ...result, alternatives }),
    });
  }

  /** B-21: jiné místnosti ve stejném čase a jiné časy v původní místnosti pro aktivní budoucí rezervaci. */
  async alternatives(id: string, actor: AuthUser): Promise<ReservationAlternative[]> {
    const current = await this.prisma.reservation.findUnique({ where: { id }, include: { event: true } });
    // Vlastník akce a admin; správce prostor řeší výpadky i u cizích akcí (vidí jen místnosti a časy).
    if (!current || !(canManageEvent(actor, current.event.organizerId) || canDecideReservation(actor)))
      throw new NotFoundException('Rezervace nenalezena.');
    if (current.status !== 'PENDING' && current.status !== 'CONFIRMED')
      throw new ConflictException('Alternativy lze hledat jen pro čekající nebo potvrzenou rezervaci.');
    if (current.startsAt.getTime() <= Date.now())
      throw new ConflictException('Pro probíhající nebo minulou rezervaci se alternativy nehledají.');
    return this.computeAlternatives(current);
  }

  private async computeAlternatives(current: {
    id: string;
    eventId: string;
    roomId: string;
    startsAt: Date;
    endsAt: Date;
    event: { expectedAttendees: number; capacityLimit: number | null };
  }): Promise<ReservationAlternative[]> {
    const registered = await this.prisma.registration.count({
      where: { eventId: current.eventId, status: 'REGISTERED' },
    });
    const { expectedAttendees, capacityLimit } = current.event;
    return this.availability.alternatives(
      current,
      Math.max(expectedAttendees, capacityLimit ?? 0, registered),
    );
  }

  private mergedInterval(current: Reservation, change: ChangeReservation) {
    // PATCH může poslat jen jednu hranici; validuje se výsledný interval (stejně jako validateReservationChange).
    const merged = new ZodValidationPipe(TimeRangeSchema).transform({
      startsAt: change.startsAt ?? current.startsAt,
      endsAt: change.endsAt ?? current.endsAt,
    });
    return {
      startsAt: new Date(merged.startsAt).toISOString(),
      endsAt: new Date(merged.endsAt).toISOString(),
    };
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
    action: 'created' | 'changed' | 'cancelled',
    before: Reservation | null,
    after: Reservation,
    actor: AuthUser,
  ): Promise<DomainEvent<'reservation.created' | 'reservation.changed' | 'reservation.cancelled'>> {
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
      name: `reservation.${action}`,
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

/** Kolize dostupnosti při přesunu; služba ji převede na 409 s alternativami (UC5 6a). */
class ReservationMoveConflict extends ConflictException {
  constructor(readonly result: ConflictCheckResult) {
    super({ message: 'Rezervaci nelze přesunout na zvolenou místnost a termín.', details: result });
  }
}
