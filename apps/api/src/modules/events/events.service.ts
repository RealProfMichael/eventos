import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  Prisma,
  type Event as EventRow,
  type Registration as RegistrationRow,
  type Reservation as ReservationRow,
} from '@prisma/client';
import {
  DomainEvents,
  type DomainEvent,
  type ActorContext,
  type CalendarItem,
  type CalendarQuery,
  type ConflictCheckResult,
  type CreateEvent,
  type Dashboard,
  type DomainEventName,
  type DomainEventPayloads,
  type Event,
  type EventDetail,
  type EventImageType,
  type EventImagePosition,
  DEFAULT_IMAGE_POSITION,
  type EventQuery,
  type Registration,
  type Reservation,
  type UpdateEvent,
} from '@eventos/shared';
import { randomUUID } from 'node:crypto';
import { canManageEvent, canOrganize, canReadEvent } from '../../common/auth/policies';
import type { AuthUser } from '../../common/auth/decorators';
import { lockResources, withResourceLocks } from '../../common/prisma/resource-locks';
import { campusBuildingScope } from '../../common/campus-scope';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { AvailabilityService } from '../availability/availability.service';
import { persistDomainNotifications } from '../notifications/notification-writer';

const eventPresentation = {
  organizer: { select: { name: true } },
  image: { select: { eventId: true } },
} satisfies Prisma.EventInclude;

const eventInclude = {
  ...eventPresentation,
  reservations: true,
  registrations: true,
} satisfies Prisma.EventInclude;

type PresentedEvent = EventRow & Partial<Prisma.EventGetPayload<{ include: typeof eventPresentation }>>;
type LoadedEvent = PresentedEvent & { reservations: ReservationRow[]; registrations: RegistrationRow[] };

type PendingDomainEvent = {
  [Name in DomainEventName]: { name: Name; payload: DomainEventPayloads[Name] };
}[DomainEventName];

/** List filter kept aligned with canReadEvent: drafts stay with the owner, internal stays off the public list. */
export function eventVisibilityWhere(user: AuthUser): Prisma.EventWhereInput {
  if (user.role === 'ADMIN') return {};
  const visible: Prisma.EventWhereInput[] = [
    { organizerId: user.id },
    { status: { in: ['PUBLISHED', 'COMPLETED'] }, visibility: 'PUBLIC' },
    {
      status: { in: ['PUBLISHED', 'COMPLETED', 'CANCELLED'] },
      audienceGroupId: null,
      registrations: { some: { userId: user.id } },
    },
  ];
  if (user.role === 'SPACE_MANAGER') {
    visible.push({
      status: { in: ['PUBLISHED', 'COMPLETED'] },
      visibility: 'INTERNAL',
      audienceGroupId: null,
    });
  }
  if (user.groupIds?.length) {
    const audienceGroupId = { in: user.groupIds };
    visible.push(
      { audienceGroupId, status: { in: ['PUBLISHED', 'COMPLETED'] } },
      { audienceGroupId, status: 'CANCELLED', registrations: { some: { userId: user.id } } },
    );
  }
  return { OR: visible };
}

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly availability: AvailabilityService,
    private readonly bus: EventEmitter2,
  ) {}

  async list(query: EventQuery, user: AuthUser) {
    const term = query.q?.trim();
    const where: Prisma.EventWhereInput = {
      AND: [
        eventVisibilityWhere(user),
        query.status ? { status: query.status } : {},
        query.mine ? { organizerId: user.id } : {},
        term
          ? {
              OR: [
                { title: { contains: term, mode: 'insensitive' } },
                { description: { contains: term, mode: 'insensitive' } },
              ],
            }
          : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.event.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: eventPresentation,
      }),
      this.prisma.event.count({ where }),
    ]);
    return { items: rows.map(toEventDto), total, page: query.page, pageSize: query.pageSize };
  }

  /** Reservations overlapping [from, to) of events the user may read; same visibility and `mine` rules as list(). */
  async calendar(
    query: CalendarQuery,
    user: AuthUser,
    forAssistant = false,
    audienceGroupId?: string,
  ): Promise<CalendarItem[]> {
    const campus = forAssistant ? campusBuildingScope() : undefined;
    const rows = await this.prisma.reservation.findMany({
      where: {
        // A cancelled event keeps its (cancelled) reservations visible to whoever may still read it (UC3 6b).
        OR: [
          { status: { in: ['PENDING', 'CONFIRMED'] } },
          { status: 'CANCELLED', event: { status: 'CANCELLED' } },
        ],
        startsAt: { lt: new Date(query.to) },
        endsAt: { gt: new Date(query.from) },
        roomId: query.roomId,
        room:
          query.buildingId || campus
            ? {
                buildingId: query.buildingId,
                ...(campus ? { building: { code: { in: campus } } } : {}),
              }
            : undefined,
        event: {
          AND: [
            eventVisibilityWhere(user),
            query.mine ? { organizerId: user.id } : {},
            audienceGroupId
              ? { audienceGroupId, status: { in: ['PUBLISHED', 'COMPLETED'] } }
              : forAssistant && !query.mine
                ? { visibility: 'PUBLIC', status: { in: ['PUBLISHED', 'COMPLETED'] } }
                : {},
          ],
        },
      },
      include: {
        event: { select: { title: true, visibility: true, status: true } },
        room: { select: { code: true } },
      },
      take: forAssistant ? 31 : undefined,
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      eventId: r.eventId,
      title:
        forAssistant && !audienceGroupId && (r.event.visibility !== 'PUBLIC' || r.event.status === 'DRAFT')
          ? 'Vlastní neveřejná akce'
          : r.event.title,
      roomCode: r.room.code,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      status: r.status,
      eventStatus: r.event.status,
    }));
  }

  async get(id: string, user: AuthUser): Promise<EventDetail> {
    const event = this.ensureReadable(await this.load(this.prisma, id), user);
    return toEventDetail(event, user);
  }

  async getImage(id: string, user: AuthUser) {
    return this.prisma.$transaction(
      async (tx) => {
        this.ensureReadable(await this.load(tx, id), user);
        const image = await tx.eventImage.findUnique({ where: { eventId: id } });
        if (!image) throw new NotFoundException('Náhledový obrázek nenalezen.');
        return {
          contentType: image.contentType,
          base64: Buffer.from(image.content).toString('base64'),
          position: { x: image.positionX, y: image.positionY },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async positionImage(id: string, user: AuthUser, { x, y }: EventImagePosition) {
    return this.withEventLock(id, user, async (tx, event) => {
      this.assertMutable(event);
      const current = await tx.eventImage.findUnique({
        where: { eventId: id },
        select: { positionX: true, positionY: true },
      });
      if (!current) throw new NotFoundException('Náhledový obrázek nenalezen.');
      if (current.positionX === x && current.positionY === y)
        return { event: toEventDto(event), messages: [] };
      await tx.eventImage.update({ where: { eventId: id }, data: { positionX: x, positionY: y } });
      await this.audit.record(tx, user, {
        entityType: 'Event',
        entityId: id,
        action: 'image_changed',
        changes: {
          imagePosition: { before: { x: current.positionX, y: current.positionY }, after: { x, y } },
        },
      });
      return { event: toEventDto(event), messages: [] };
    });
  }

  async setImage(
    id: string,
    user: AuthUser,
    image?: { contentType: EventImageType; content: Buffer; position?: EventImagePosition },
  ) {
    return this.withEventLock(id, user, async (tx, event) => {
      this.assertMutable(event);
      if (image) {
        const { x, y } = image.position ?? DEFAULT_IMAGE_POSITION;
        const data = {
          contentType: image.contentType,
          content: Uint8Array.from(image.content),
          positionX: x,
          positionY: y,
        };
        await tx.eventImage.upsert({
          where: { eventId: id },
          create: { eventId: id, ...data },
          update: data,
        });
      } else if (!(await tx.eventImage.deleteMany({ where: { eventId: id } })).count) {
        return { event: toEventDto(event), messages: [] };
      }
      const updated = await tx.event.update({
        where: { id },
        data: { updatedAt: new Date() },
        include: eventPresentation,
      });
      await this.audit.record(tx, user, {
        entityType: 'Event',
        entityId: id,
        action: 'image_changed',
        changes: { hasImage: { before: !!event.image, after: !!image } },
      });
      return { event: toEventDto(updated), messages: [] };
    });
  }

  async create(input: CreateEvent, user: AuthUser): Promise<Event> {
    return this.prisma.$transaction((tx) => this.createInTransaction(tx, input, user));
  }

  async createInTransaction(
    tx: Prisma.TransactionClient,
    input: CreateEvent,
    user: AuthUser,
    actor: AuditActor = user,
  ): Promise<Event> {
    if (!canOrganize(user)) throw new ForbiddenException('Na tuto akci nemáte oprávnění');
    await this.assertAudience(tx, user, input.visibility, input.audienceGroupId);
    const event = await tx.event.create({
      data: {
        title: input.title,
        description: input.description ?? null,
        organizerId: user.id,
        status: 'DRAFT',
        visibility: input.visibility,
        ...(input.audienceGroupId ? { audienceGroupId: input.audienceGroupId } : {}),
        expectedAttendees: input.expectedAttendees,
        capacityLimit: input.capacityLimit ?? null,
        registrationOpen: input.registrationOpen,
      },
      include: eventPresentation,
    });
    const dto = toEventDto(event);
    await this.audit.record(tx, actor, {
      entityType: 'Event',
      entityId: event.id,
      action: 'created',
      changes: jsonChanges({ after: dto }),
    });
    return dto;
  }

  async update(id: string, input: UpdateEvent, user: AuthUser): Promise<Event> {
    return this.withEventLock(id, user, async (tx, event) => {
      this.assertMutable(event);
      const expected = input.expectedAttendees ?? event.expectedAttendees;
      const limit = input.capacityLimit === undefined ? event.capacityLimit : input.capacityLimit;
      const reopening =
        event.status === 'PUBLISHED' && !event.registrationOpen && input.registrationOpen === true;
      if (reopening) this.assertConfirmedReservation(event);
      if (input.expectedAttendees !== undefined || input.capacityLimit !== undefined || reopening) {
        this.assertRegistrationLimit(event, expected, limit);
        await this.assertRoomsFit(tx, event, user, expected, limit);
      }
      const data: Prisma.EventUncheckedUpdateInput = {};
      if (input.title !== undefined && input.title !== event.title) data.title = input.title;
      if (input.description !== undefined && input.description !== event.description)
        data.description = input.description;
      const visibility = input.visibility ?? event.visibility;
      const group = input.audienceGroupId === undefined ? event.audienceGroupId : input.audienceGroupId;
      if (visibility !== event.visibility || (group ?? null) !== (event.audienceGroupId ?? null)) {
        await this.assertAudience(tx, user, visibility, group);
        if (event.status === 'PUBLISHED' && group && group !== event.audienceGroupId) {
          const participants = event.registrations
            .filter(({ status }) => status !== 'CANCELLED')
            .map(({ userId }) => userId);
          const members = await tx.eventGroupMember.count({
            where: { groupId: group, userId: { in: participants } },
          });
          if (members !== participants.length) {
            throw new ConflictException(
              'Někteří přihlášení nebo čekající účastníci nejsou členy vybrané skupiny.',
            );
          }
        }
        if (visibility !== event.visibility) data.visibility = visibility;
        // Update the two columns in one statement to satisfy the database audience constraint.
        if ((group ?? null) !== event.audienceGroupId) data.audienceGroupId = group ?? null;
      }
      if (input.expectedAttendees !== undefined && input.expectedAttendees !== event.expectedAttendees) {
        data.expectedAttendees = input.expectedAttendees;
      }
      if (input.capacityLimit !== undefined && input.capacityLimit !== event.capacityLimit) {
        data.capacityLimit = input.capacityLimit;
      }
      if (input.registrationOpen !== undefined && input.registrationOpen !== event.registrationOpen) {
        data.registrationOpen = input.registrationOpen;
      }
      if (Object.keys(data).length === 0) return { event: toEventDto(event), messages: [] };
      const saved = await tx.event.update({ where: { id: event.id }, data, include: eventPresentation });
      const after = toEventDto(saved);
      const changes = fieldChanges(
        { ...toEventDto(event), audienceGroupId: event.audienceGroupId },
        { ...after, audienceGroupId: saved.audienceGroupId },
      );
      await this.audit.record(tx, user, {
        entityType: 'Event',
        entityId: event.id,
        action: 'updated',
        changes: jsonChanges(changes),
      });
      return {
        event: after,
        messages: [this.eventMessage(user, DomainEvents.EventUpdated, event.id, changes)],
      };
    });
  }

  async publish(id: string, user: AuthUser): Promise<Event> {
    return this.withEventLock(id, user, async (tx, event) => {
      if (event.status !== 'DRAFT') throw conflict('Zveřejnit lze jen koncept.');
      await this.assertAudience(tx, user, event.visibility, event.audienceGroupId);
      this.assertConfirmedReservation(event);
      this.assertRegistrationLimit(event, event.expectedAttendees, event.capacityLimit);
      await this.assertRoomsFit(tx, event, user, event.expectedAttendees, event.capacityLimit);
      const saved = await tx.event.update({
        where: { id: event.id },
        data: { status: 'PUBLISHED', registrationOpen: true },
        include: eventPresentation,
      });
      const before = toEventDto(event);
      const after = toEventDto(saved);
      const changes = fieldChanges(before, after);
      await this.audit.record(tx, user, {
        entityType: 'Event',
        entityId: event.id,
        action: 'published',
        changes: jsonChanges(changes),
      });
      return {
        event: after,
        messages: [this.eventMessage(user, DomainEvents.EventUpdated, event.id, changes)],
      };
    });
  }

  async cancel(id: string, user: AuthUser): Promise<Event> {
    return this.withEventLock(id, user, async (tx, event) => {
      if (event.status === 'COMPLETED') throw conflict('Dokončenou akci nelze zrušit.');
      if (event.status === 'CANCELLED') throw conflict('Akce už je zrušená.');
      const reservations = activeReservations(event);
      const registrations = event.registrations.filter(
        (registration) => registration.status === 'REGISTERED' || registration.status === 'WAITLISTED',
      );
      if (reservations.length) {
        await tx.reservation.updateMany({
          where: { id: { in: reservations.map((reservation) => reservation.id) } },
          data: { status: 'CANCELLED' },
        });
      }
      if (registrations.length) {
        await tx.registration.updateMany({
          where: { id: { in: registrations.map((registration) => registration.id) } },
          data: { status: 'CANCELLED' },
        });
      }
      const saved = await tx.event.update({
        where: { id: event.id },
        data: { status: 'CANCELLED', registrationOpen: false },
        include: eventPresentation,
      });
      const actor = this.actor(user);
      const before = toEventDto(event);
      const after = toEventDto(saved);
      const changes = {
        ...fieldChanges(before, after),
        cancelledReservationIds: { before: [], after: reservations.map((reservation) => reservation.id) },
        cancelledRegistrationIds: { before: [], after: registrations.map((registration) => registration.id) },
      };
      await this.audit.record(tx, user, {
        entityType: 'Event',
        entityId: event.id,
        action: 'cancelled',
        changes: jsonChanges(changes),
      });
      for (const reservation of reservations) {
        await this.audit.record(tx, user, {
          entityType: 'Reservation',
          entityId: reservation.id,
          action: 'cancelled',
          changes: jsonChanges({ status: { before: reservation.status, after: 'CANCELLED' } }),
        });
      }
      for (const registration of registrations) {
        await this.audit.record(tx, user, {
          entityType: 'Registration',
          entityId: registration.id,
          action: 'cancelled',
          changes: jsonChanges({ status: { before: registration.status, after: 'CANCELLED' } }),
        });
      }
      const messages: PendingDomainEvent[] = [
        { name: DomainEvents.EventCancelled, payload: { actor, eventId: event.id, changes } },
        ...reservations.map((reservation): PendingDomainEvent => ({
          name: DomainEvents.ReservationCancelled,
          payload: {
            actor,
            reservationId: reservation.id,
            eventId: event.id,
            roomId: reservation.roomId,
            startsAt: reservation.startsAt.toISOString(),
            endsAt: reservation.endsAt.toISOString(),
            changes: { status: { before: reservation.status, after: 'CANCELLED' } },
          },
        })),
        ...registrations.map((registration): PendingDomainEvent => ({
          name: DomainEvents.RegistrationCancelled,
          payload: {
            actor,
            eventId: event.id,
            registrationId: registration.id,
            userId: registration.userId,
          },
        })),
      ];
      return { event: after, messages };
    });
  }

  async dashboard(user: AuthUser): Promise<Dashboard> {
    const now = new Date();
    const [events, reservations, registrations, unreadNotifications] = await Promise.all([
      this.prisma.event.findMany({
        where: {
          organizerId: user.id,
          status: { in: ['DRAFT', 'PUBLISHED'] },
          OR: [
            { reservations: { none: { status: { in: ['PENDING', 'CONFIRMED'] } } } },
            {
              reservations: { some: { status: { in: ['PENDING', 'CONFIRMED'] }, endsAt: { gt: now } } },
            },
          ],
        },
        orderBy: { updatedAt: 'desc' },
        take: 50,
        include: eventPresentation,
      }),
      this.prisma.reservation.findMany({
        where: { requestedById: user.id, status: { in: ['PENDING', 'CONFIRMED'] }, endsAt: { gt: now } },
        orderBy: { startsAt: 'asc' },
        take: 50,
      }),
      this.prisma.registration.findMany({
        where: {
          userId: user.id,
          status: { in: ['REGISTERED', 'WAITLISTED'] },
          event: {
            status: 'PUBLISHED',
            organizerId: { not: user.id },
            AND: [eventVisibilityWhere(user)],
            reservations: { some: { status: 'CONFIRMED', endsAt: { gt: now } } },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);
    return {
      events: events.map(toEventDto),
      reservations: reservations.map((reservation) => toReservationDto(reservation)),
      registrations: registrations.map(toRegistrationDto),
      unreadNotifications,
    };
  }

  private async assertAudience(
    tx: Prisma.TransactionClient,
    actor: AuthUser,
    visibility: Event['visibility'],
    groupId?: string | null,
  ) {
    if (!groupId) return;
    if (visibility !== 'INTERNAL') throw new ConflictException('Skupinu lze vybrat jen u interní akce.');
    const group = await tx.eventGroup.findFirst({
      where: { id: groupId, ...(actor.role === 'ADMIN' ? {} : { members: { some: { userId: actor.id } } }) },
      select: { id: true },
    });
    if (!group) throw new ForbiddenException('Pro tuto skupinu nemáte oprávnění pořádat akci.');
  }

  private async withEventLock(
    id: string,
    user: AuthUser,
    run: (
      tx: Prisma.TransactionClient,
      event: LoadedEvent,
    ) => Promise<{ event: Event; messages: PendingDomainEvent[] }>,
  ) {
    this.ensureManageable(this.ensureReadable(await this.load(this.prisma, id), user), user);
    const outcome = await withResourceLocks(this.prisma, [`event:${id}`], async (tx) => {
      const locked = this.ensureManageable(this.ensureReadable(await this.load(tx, id), user), user);
      await lockResources(
        tx,
        activeReservations(locked).map((reservation) => `room:${reservation.roomId}`),
      );
      const event = this.ensureManageable(this.ensureReadable(await this.load(tx, id), user), user);
      const result = await run(tx, event);
      const messages = result.messages.map(
        (message) => ({ ...message, id: randomUUID(), occurredAt: new Date().toISOString() }) as DomainEvent,
      );
      for (const message of messages) {
        // Event cancellation already covers its child changes once per recipient.
        if (messages.some((item) => item.name === 'event.cancelled') && message.name !== 'event.cancelled')
          continue;
        await persistDomainNotifications(tx, message);
      }
      return { event: result.event, messages };
    });
    for (const message of outcome.messages) this.emit(message);
    return outcome.event;
  }

  private async load(client: PrismaService | Prisma.TransactionClient, id: string) {
    return client.event.findUnique({ where: { id }, include: eventInclude });
  }

  private ensureReadable(event: LoadedEvent | null, user: AuthUser): LoadedEvent {
    if (!event || !canReadEvent(user, event, isParticipant(event, user.id))) {
      throw new NotFoundException('Akce nenalezena');
    }
    return event;
  }

  private ensureManageable(event: LoadedEvent, user: AuthUser) {
    if (!canManageEvent(user, event.organizerId))
      throw new ForbiddenException('Na tuto akci nemáte oprávnění');
    return event;
  }

  private assertMutable(event: LoadedEvent) {
    if (event.status === 'CANCELLED' || event.status === 'COMPLETED') {
      throw conflict('Zrušenou nebo dokončenou akci nelze měnit.');
    }
  }

  private assertConfirmedReservation(event: LoadedEvent) {
    const active = activeReservations(event);
    if (active.length !== 1 || active[0].status !== 'CONFIRMED' || active[0].startsAt.getTime() <= Date.now())
      throw conflict('Zveřejnění a otevření přihlášek vyžadují budoucí potvrzenou rezervaci.');
  }

  private assertRegistrationLimit(event: LoadedEvent, expected: number, limit: number | null) {
    const seats = event.registrations.filter(
      (registration) =>
        registration.userId !== event.organizerId &&
        (registration.status === 'REGISTERED' || registration.status === 'ATTENDED'),
    ).length;
    if (seats > (limit ?? expected)) throw conflict('Nový limit nepojme již přihlášené účastníky.');
  }

  private async assertRoomsFit(
    tx: Prisma.TransactionClient,
    event: LoadedEvent,
    user: AuthUser,
    expected: number,
    limit: number | null,
  ) {
    for (const reservation of activeReservations(event)) {
      const result = await this.availability.check(
        {
          roomId: reservation.roomId,
          startsAt: reservation.startsAt.toISOString(),
          endsAt: reservation.endsAt.toISOString(),
          expectedAttendees: Math.max(expected, limit ?? expected),
          ignoreReservationId: reservation.id,
        },
        user,
        tx,
      );
      rejectConflicts(result);
    }
  }

  private actor(user: AuthUser): ActorContext {
    return { userId: user.id, name: user.name, type: 'USER', correlationId: randomUUID() };
  }

  private eventMessage(
    user: AuthUser,
    name: typeof DomainEvents.EventUpdated,
    eventId: string,
    changes: DomainEventPayloads['event.updated']['changes'],
  ): PendingDomainEvent {
    return { name, payload: { actor: this.actor(user), eventId, changes } };
  }

  private emit(event: DomainEvent) {
    // The transaction is committed. Listener failures must not turn a successful write into HTTP 500.
    try {
      void this.bus.emitAsync(event.name, event).catch(() => {
        this.logger.warn('Odběratel události akce selhal po commitu.');
      });
    } catch {
      this.logger.warn('Odběratel události akce selhal po commitu.');
    }
  }
}

function activeReservations(event: LoadedEvent) {
  return event.reservations.filter(
    (reservation) => reservation.status === 'PENDING' || reservation.status === 'CONFIRMED',
  );
}

function isParticipant(event: LoadedEvent, userId: string) {
  return event.registrations.some((registration) => registration.userId === userId);
}

function conflict(message: string, details?: unknown): never {
  throw new ConflictException({ statusCode: 409, message, ...(details === undefined ? {} : { details }) });
}

function rejectConflicts(result: ConflictCheckResult) {
  if (!result.ok)
    conflict(result.conflicts.map((item) => item.message).join(' '), { conflicts: result.conflicts });
}

function jsonChanges(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function fieldChanges(before: Event, after: Event) {
  const changes: Record<string, { before: unknown; after: unknown }> = {};
  for (const key of Object.keys(after) as (keyof Event)[]) {
    if (key === 'id' || key === 'createdAt' || key === 'updatedAt') continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      changes[key] = { before: before[key], after: after[key] };
    }
  }
  return changes;
}

function toEventDto(event: PresentedEvent): Event {
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    organizerId: event.organizerId,
    ...(event.organizer ? { organizerName: event.organizer.name, hasImage: !!event.image } : {}),
    status: event.status,
    visibility: event.visibility,
    ...(event.audienceGroupId ? { audienceGroupId: event.audienceGroupId } : {}),
    expectedAttendees: event.expectedAttendees,
    capacityLimit: event.capacityLimit,
    registrationOpen: event.registrationOpen,
    createdAt: event.createdAt.toISOString(),
    updatedAt: event.updatedAt.toISOString(),
  };
}

function toReservationDto(reservation: ReservationRow, hideNote = false): Reservation {
  return {
    id: reservation.id,
    eventId: reservation.eventId,
    roomId: reservation.roomId,
    startsAt: reservation.startsAt.toISOString(),
    endsAt: reservation.endsAt.toISOString(),
    status: reservation.status,
    requestedById: reservation.requestedById,
    decidedById: reservation.decidedById,
    decidedAt: reservation.decidedAt?.toISOString() ?? null,
    note: hideNote ? null : reservation.note,
  };
}

function toRegistrationDto(registration: RegistrationRow): Registration {
  return {
    id: registration.id,
    eventId: registration.eventId,
    userId: registration.userId,
    status: registration.status,
    createdAt: registration.createdAt.toISOString(),
  };
}

function toEventDetail(event: LoadedEvent, user: AuthUser): EventDetail {
  const hideNote = !canManageEvent(user, event.organizerId);
  const participants = event.registrations.filter(
    (registration) => registration.userId !== event.organizerId,
  );
  const mine = participants.find((registration) => registration.userId === user.id) ?? null;
  return {
    ...toEventDto(event),
    reservations: [...event.reservations]
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id))
      .map((reservation) => toReservationDto(reservation, hideNote)),
    registeredCount: participants.filter(
      (registration) => registration.status === 'REGISTERED' || registration.status === 'ATTENDED',
    ).length,
    waitlistedCount: participants.filter((registration) => registration.status === 'WAITLISTED').length,
    myRegistration: mine ? toRegistrationDto(mine) : null,
  };
}
