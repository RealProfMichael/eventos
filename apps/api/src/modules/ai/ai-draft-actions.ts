import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type AiAction as ActionRow } from '@prisma/client';
import {
  AiActionSchema,
  AiOperationSchema,
  type AiOperation,
  type AiReservationTarget,
  type CreateEvent,
  type RoomSelection,
} from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { canOrganize } from '../../common/auth/policies';
import { campusBuildingScope } from '../../common/campus-scope';
import { isRoomAvailableInCatalog, requiresRoomApproval } from '../catalog/room-policy';
import { PrismaService } from '../../common/prisma/prisma.service';
import { lockResources, withResourceLocks } from '../../common/prisma/resource-locks';
import { EventsService } from '../events/events.service';
import { ReservationsService } from '../reservations/reservations.service';
import { AvailabilityService } from '../availability/availability.service';
import { reservationWriteError } from '../reservations/reservation-errors';

function dto(row: ActionRow) {
  return AiActionSchema.parse({ ...row, expiresAt: row.expiresAt.toISOString() });
}

@Injectable()
export class AiDraftActions {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsService,
    private readonly reservations: ReservationsService,
    private readonly availability: AvailabilityService,
  ) {}

  get enabled() {
    return process.env.AI_DRAFT_PROPOSALS_ENABLED === 'true';
  }

  propose(user: AuthUser, input: CreateEvent) {
    return this.save(user, { kind: 'CREATE_EVENT', input: { ...input, registrationOpen: false } });
  }

  async proposeReservation(
    user: AuthUser,
    target: AiReservationTarget,
    range: Omit<RoomSelection, 'expectedAttendees'>,
  ) {
    if (!this.enabled || !canOrganize(user)) throw new ForbiddenException('Návrh rezervace není povolen.');
    if (Date.parse(range.startsAt) <= Date.now()) return { error: 'TERM_NOT_FUTURE' as const };
    const [existing, room] = await Promise.all([
      target.type === 'existing'
        ? this.prisma.event.findFirst({
            where: { id: target.eventId, organizerId: user.id, status: { in: ['DRAFT', 'PUBLISHED'] } },
            select: {
              title: true,
              expectedAttendees: true,
              capacityLimit: true,
              reservations: {
                where: { status: { in: ['PENDING', 'CONFIRMED'] } },
                select: { id: true },
                take: 1,
              },
            },
          })
        : null,
      this.prisma.room.findUnique({
        where: { id: range.roomId },
        select: {
          code: true,
          isActive: true,
          archivedAt: true,
          requiresApproval: true,
          approvalOverride: true,
          building: { select: { code: true } },
        },
      }),
    ]);
    if (target.type === 'existing' && !existing) return { error: 'OWN_EVENT_NOT_FOUND' as const };
    if (existing?.reservations.length) return { error: 'EVENT_ALREADY_RESERVED' as const };
    const campus = campusBuildingScope();
    if (!room || !isRoomAvailableInCatalog(room) || (campus && !campus.includes(room.building.code)))
      return { error: 'ROOM_NOT_FOUND' as const };
    const event = target.type === 'new' ? target.event : existing!;
    const slot = { ...range, expectedAttendees: Math.max(event.expectedAttendees, event.capacityLimit ?? 0) };
    const availability = await this.availability.check(slot, user);
    if (!availability.ok)
      return {
        error: 'ROOM_UNAVAILABLE' as const,
        conflicts: availability.conflicts.map(({ kind, startsAt, endsAt }) => ({ kind, startsAt, endsAt })),
      };
    return {
      action: await this.save(user, {
        kind: 'PLAN_RESERVATION',
        target,
        slot,
        eventLabel: event.title,
        roomLabel: `${room.building.code} / ${room.code}`,
        requiresApproval: requiresRoomApproval(room),
      }),
    };
  }

  private async save(user: AuthUser, operation: AiOperation) {
    if (!this.enabled || !canOrganize(user)) throw new ForbiddenException('Návrh není povolen.');
    return dto(
      await this.prisma.aiAction.create({
        data: { userId: user.id, operation, expiresAt: new Date(Date.now() + 10 * 60_000) },
      }),
    );
  }

  async statusFor(id: string, user: AuthUser) {
    const row = await this.prisma.aiAction.findFirst({
      where: { id, userId: user.id },
      select: { status: true, expiresAt: true },
    });
    if (!row || (row.status === 'PROPOSED' && row.expiresAt.getTime() <= Date.now()))
      return { status: 'EXPIRED' };
    return { status: row.status };
  }

  async resolve(id: string, user: AuthUser, decision: 'confirm' | 'cancel') {
    if (!this.enabled) throw new NotFoundException('Návrh nebyl nalezen.');
    const result = await withResourceLocks(this.prisma, [`ai-action:${id}`], async (tx) => {
      const row = await tx.aiAction.findFirst({ where: { id, userId: user.id } });
      if (!row) throw new NotFoundException('Návrh nebyl nalezen.');
      if (row.status !== 'PROPOSED') return { action: dto(row) };
      if (row.expiresAt.getTime() <= Date.now() || decision === 'cancel') {
        return {
          action: dto(
            await tx.aiAction.update({
              where: { id },
              data: {
                status:
                  decision === 'cancel' && row.expiresAt.getTime() > Date.now() ? 'CANCELLED' : 'EXPIRED',
              },
            }),
          ),
        };
      }
      const operation = AiOperationSchema.parse(row.operation);
      if (operation.kind !== 'CREATE_EVENT' && operation.kind !== 'PLAN_RESERVATION')
        throw new ConflictException('Tento typ návrhu není dostupný.');
      if (operation.kind === 'PLAN_RESERVATION') {
        await lockResources(tx, [
          `room:${operation.slot.roomId}`,
          ...(operation.target.type === 'existing' ? [`event:${operation.target.eventId}`] : []),
        ]);
      }
      // Role changes and account removals use this same user row. Lock it after room/event locks.
      const [current] = await tx.$queryRaw<(Pick<AuthUser, 'role'> & { disabledAt: Date | null })[]>`
        SELECT role, "disabledAt" FROM "User" WHERE id = ${user.id} FOR UPDATE
      `;
      if (!current || current.disabledAt || !canOrganize({ ...user, role: current.role }))
        throw new ForbiddenException('Už nemáte oprávnění potvrdit návrh.');
      if (row.expiresAt.getTime() <= Date.now()) {
        return { action: dto(await tx.aiAction.update({ where: { id }, data: { status: 'EXPIRED' } })) };
      }
      const actor = { ...user, role: current.role };
      const audit = { type: 'AI' as const, userId: user.id, actionId: id };
      await tx.aiAction.update({ where: { id }, data: { status: 'EXECUTED' } });

      const eventInput =
        operation.kind === 'CREATE_EVENT'
          ? operation.input
          : operation.target.type === 'new'
            ? operation.target.event
            : undefined;
      const eventId = eventInput
        ? (
            await this.events.createInTransaction(
              tx,
              { ...eventInput, registrationOpen: false },
              actor,
              audit,
            )
          ).id
        : operation.kind === 'PLAN_RESERVATION' && operation.target.type === 'existing'
          ? operation.target.eventId
          : undefined;
      if (!eventId) throw new ConflictException('Chybí akce pro návrh.');

      const booking =
        operation.kind === 'PLAN_RESERVATION'
          ? await this.reservations.createInTransaction(
              tx,
              {
                eventId,
                roomId: operation.slot.roomId,
                startsAt: operation.slot.startsAt,
                endsAt: operation.slot.endsAt,
              },
              actor,
              audit,
            )
          : undefined;
      const saved = await tx.aiAction.update({
        where: { id },
        data: {
          result: {
            eventId,
            ...(booking
              ? {
                  reservationId: booking.reservation.id,
                  reservationStatus: booking.reservation.status,
                }
              : {}),
          } satisfies Prisma.InputJsonObject,
        },
      });
      return { action: dto(saved), notification: booking?.event };
    }).catch(reservationWriteError);
    if (result.notification) this.reservations.publish(result.notification);
    return result.action;
  }
}
