import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type {
  Event as EventRow,
  Registration as RegistrationRow,
  Reservation as ReservationRow,
} from '@prisma/client';
import { EventDetailSchema, type ConflictCheckResult } from '@eventos/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../common/auth/decorators';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AvailabilityService } from '../availability/availability.service';
import { EventsService, eventVisibilityWhere } from './events.service';

const organizer: AuthUser = { id: 'org', email: 'o@eventos.local', name: 'Olga', role: 'ORGANIZER' };
const member: AuthUser = { id: 'mem', email: 'm@eventos.local', name: 'Standa', role: 'MEMBER' };
const manager: AuthUser = { id: 'mgr', email: 's@eventos.local', name: 'Stanislav', role: 'SPACE_MANAGER' };
const admin: AuthUser = { id: 'adm', email: 'a@eventos.local', name: 'Adéla', role: 'ADMIN' };
// Relativně k dnešku: pevné datum v testu po svém uplynutí rozbilo dashboard (endsAt > now).
const future = new Date(Date.now() + 30 * 86_400_000);
const past = new Date('2026-10-01T15:00:00.000Z');

type StoredEvent = EventRow & { reservations: ReservationRow[]; registrations: RegistrationRow[] };

function matchValue(actual: unknown, expected: unknown): boolean {
  if (expected && typeof expected === 'object' && !(expected instanceof Date)) {
    const record = expected as { in?: unknown[]; contains?: string; gt?: Date; not?: unknown };
    if (record.in) return record.in.includes(actual);
    if (record.contains !== undefined) {
      return String(actual ?? '')
        .toLowerCase()
        .includes(record.contains.toLowerCase());
    }
    if (record.gt) return actual instanceof Date && actual > record.gt;
    if (Object.hasOwn(record, 'not')) return !matchValue(actual, record.not);
    throw new Error(`Neznámý operátor filtru: ${Object.keys(record).join(',')}`);
  }
  return actual === expected;
}

function matchEvent(event: StoredEvent, where: Record<string, unknown> | undefined): boolean {
  if (!where || Object.keys(where).length === 0) return true;
  return Object.entries(where).every(([key, value]) => {
    if (key === 'AND') return (value as Record<string, unknown>[]).every((part) => matchEvent(event, part));
    if (key === 'OR') return (value as Record<string, unknown>[]).some((part) => matchEvent(event, part));
    if (key === 'reservations') {
      const filter = value as { none?: Record<string, unknown>; some?: Record<string, unknown> };
      if (filter.none) return !event.reservations.some((reservation) => matchRow(reservation, filter.none!));
      if (filter.some) return event.reservations.some((reservation) => matchRow(reservation, filter.some!));
    }
    if (key === 'registrations') {
      const filter = value as { some?: { userId: string } };
      return event.registrations.some((registration) => registration.userId === filter.some?.userId);
    }
    if (
      ['organizerId', 'status', 'visibility', 'audienceGroupId', 'title', 'description', 'id'].includes(key)
    ) {
      return matchValue(event[key as keyof StoredEvent], value);
    }
    throw new Error(`Neznámý filtr akce: ${key}`);
  });
}

function matchRow(row: object, where: Record<string, unknown>, event?: StoredEvent): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'event') return matchEvent(event!, value as Record<string, unknown>);
    return matchValue((row as Record<string, unknown>)[key], value);
  });
}

function memory() {
  const events: StoredEvent[] = [];
  const notifications: { userId: string; readAt: Date | null }[] = [];
  const audits: { action: string; entityType: string; entityId: string }[] = [];
  const locks: string[] = [];
  const log: string[] = [];
  let sequence = 0;
  const store = {
    event: {
      findMany: async ({
        where,
        skip = 0,
        take,
      }: {
        where?: Record<string, unknown>;
        skip?: number;
        take?: number;
      }) =>
        events
          .filter((event) => matchEvent(event, where))
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.id.localeCompare(b.id))
          .slice(skip, take === undefined ? undefined : skip + take)
          .map((event) => structuredClone(event)),
      count: async ({ where }: { where?: Record<string, unknown> }) =>
        events.filter((event) => matchEvent(event, where)).length,
      findUnique: async ({ where }: { where: { id: string } }) =>
        structuredClone(events.find((event) => event.id === where.id) ?? null),
      create: async ({ data }: { data: Partial<StoredEvent> }) => {
        const event = {
          id: `evt-${++sequence}`,
          description: null,
          status: 'DRAFT',
          visibility: 'PUBLIC',
          capacityLimit: null,
          registrationOpen: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          reservations: [],
          registrations: [],
          ...data,
        } as StoredEvent;
        events.push(event);
        return structuredClone(event);
      },
      update: async ({ where, data }: { where: { id: string }; data: Partial<StoredEvent> }) => {
        const event = events.find((item) => item.id === where.id);
        if (!event) throw new Error('missing');
        Object.assign(event, data, { updatedAt: new Date() });
        return structuredClone(event);
      },
    },
    reservation: {
      findMany: async ({ where, take }: { where: Record<string, unknown>; take?: number }) =>
        events
          .flatMap((event) => event.reservations)
          .filter((reservation) => matchRow(reservation, where))
          .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
          .slice(0, take ?? Number.POSITIVE_INFINITY)
          .map((reservation) => structuredClone(reservation)),
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Partial<ReservationRow>;
      }) => {
        let count = 0;
        for (const event of events) {
          for (const reservation of event.reservations) {
            if (!matchRow(reservation, where)) continue;
            Object.assign(reservation, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
    },
    registration: {
      findMany: async ({ where, take }: { where: Record<string, unknown>; take?: number }) => {
        const rows = events.flatMap((event) =>
          event.registrations.filter((registration) => matchRow(registration, where, event)),
        );
        return rows
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, take ?? Number.POSITIVE_INFINITY)
          .map((registration) => structuredClone(registration));
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Partial<RegistrationRow>;
      }) => {
        let count = 0;
        for (const event of events) {
          for (const registration of event.registrations) {
            if (!matchRow(registration, where, event)) continue;
            Object.assign(registration, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    notificationMessage: { createMany: vi.fn() },
    notification: {
      createMany: async () => ({ count: 0 }),
      count: async ({ where }: { where: { userId: string; readAt: null } }) =>
        notifications.filter((item) => item.userId === where.userId && item.readAt === null).length,
    },
    auditLog: {
      create: async ({ data }: { data: { action: string; entityType: string; entityId: string } }) => {
        audits.push(data);
        log.push('audit');
        return data;
      },
    },
    $queryRaw: (_query: TemplateStringsArray, key: string) => {
      locks.push(key);
      return Promise.resolve([]);
    },
  };
  const prisma = {
    ...store,
    $transaction: async (run: (tx: typeof store) => Promise<unknown>) => {
      log.push('begin');
      try {
        const result = await run(store);
        log.push('commit');
        return result;
      } catch (error) {
        log.push('rollback');
        throw error;
      }
    },
  };
  return { events, notifications, audits, locks, log, prisma };
}

function reservation(
  id: string,
  status: ReservationRow['status'],
  startsAt: Date,
  roomId = 'room-1',
): ReservationRow {
  return {
    id,
    eventId: '',
    roomId,
    startsAt,
    endsAt: new Date(startsAt.getTime() + 60 * 60 * 1000),
    status,
    requestedById: organizer.id,
    decidedById: null,
    decidedAt: null,
    note: 'Soukromá poznámka',
    createdAt: startsAt,
    updatedAt: startsAt,
  };
}

function registration(
  id: string,
  userId: string,
  status: RegistrationRow['status'] = 'REGISTERED',
): RegistrationRow {
  return { id, eventId: '', userId, status, createdAt: new Date('2026-10-20T10:00:00.000Z') };
}

function seed(
  db: ReturnType<typeof memory>,
  input: Partial<StoredEvent> & Pick<StoredEvent, 'title' | 'organizerId'>,
) {
  const event = {
    id: input.id ?? `evt-${db.events.length + 1}`,
    description: input.description ?? null,
    status: input.status ?? 'DRAFT',
    visibility: input.visibility ?? 'PUBLIC',
    audienceGroupId: input.audienceGroupId ?? null,
    expectedAttendees: input.expectedAttendees ?? 10,
    capacityLimit: input.capacityLimit ?? null,
    registrationOpen: input.registrationOpen ?? false,
    createdAt: input.createdAt ?? new Date('2026-10-21T08:00:00.000Z'),
    updatedAt: input.updatedAt ?? new Date('2026-10-21T08:00:00.000Z'),
    reservations: input.reservations ?? [],
    registrations: input.registrations ?? [],
    title: input.title,
    organizerId: input.organizerId,
  } satisfies StoredEvent;
  for (const item of event.reservations) item.eventId = event.id;
  for (const item of event.registrations) item.eventId = event.id;
  db.events.push(event);
  return event;
}

function serviceFor(db: ReturnType<typeof memory>) {
  const availability = {
    check: vi.fn(async (): Promise<ConflictCheckResult> => ({ ok: true, conflicts: [] })),
  };
  const bus = {
    emitAsync: vi.fn((_name: string, event: { payload: { actor: { correlationId: string } } }) => {
      db.log.push('emit');
      return Promise.resolve([event]);
    }),
  };
  const service = new EventsService(
    db.prisma as unknown as PrismaService,
    new AuditService(db.prisma as unknown as PrismaService),
    availability as unknown as AvailabilityService,
    bus as unknown as EventEmitter2,
  );
  return { service, availability, bus };
}

describe('event visibility', () => {
  it('keeps drafts and internal events out of the public filter', () => {
    expect(eventVisibilityWhere(member)).toEqual({
      OR: [
        { organizerId: member.id },
        { status: { in: ['PUBLISHED', 'COMPLETED'] }, visibility: 'PUBLIC' },
        {
          status: { in: ['PUBLISHED', 'COMPLETED', 'CANCELLED'] },
          audienceGroupId: null,
          registrations: { some: { userId: member.id } },
        },
      ],
    });
    expect(eventVisibilityWhere(manager).OR).toContainEqual({
      status: { in: ['PUBLISHED', 'COMPLETED'] },
      visibility: 'INTERNAL',
      audienceGroupId: null,
    });
    expect(eventVisibilityWhere(admin)).toEqual({});
  });
});

describe('events service', () => {
  afterEach(() => vi.restoreAllMocks());

  it('creates a draft for the signed-in organizer and audits it before commit', async () => {
    const db = memory();
    const { service, bus } = serviceFor(db);
    const created = await service.create(
      { title: 'Seminář', visibility: 'INTERNAL', expectedAttendees: 8, registrationOpen: false },
      organizer,
    );
    expect(created).toMatchObject({ status: 'DRAFT', organizerId: organizer.id, visibility: 'INTERNAL' });
    expect(db.audits).toEqual([
      expect.objectContaining({ action: 'created', entityId: created.id, entityType: 'Event' }),
    ]);
    expect(db.log).toEqual(['begin', 'audit', 'commit']);
    expect(bus.emitAsync).not.toHaveBeenCalled();
    await expect(
      service.create(
        { title: 'Cizí', visibility: 'PUBLIC', expectedAttendees: 1, registrationOpen: false },
        member,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('lists only events the caller is allowed to read', async () => {
    const db = memory();
    seed(db, { id: 'draft', title: 'Koncept', organizerId: organizer.id });
    seed(db, {
      id: 'public',
      title: 'Hackathon',
      organizerId: 'other',
      status: 'PUBLISHED',
      updatedAt: new Date('2026-10-21T12:00:00.000Z'),
    });
    seed(db, {
      id: 'internal',
      title: 'Interní',
      organizerId: 'other',
      status: 'PUBLISHED',
      visibility: 'INTERNAL',
    });
    seed(db, {
      id: 'cancelled',
      title: 'Zrušená',
      organizerId: 'other',
      status: 'CANCELLED',
      registrations: [registration('reg-1', member.id)],
    });
    const { service } = serviceFor(db);
    const visible = await service.list({ page: 1, pageSize: 50 }, member);
    expect(visible.items.map((event) => event.id).sort()).toEqual(['cancelled', 'public']);
    expect(visible.total).toBe(2);
    expect((await service.list({ page: 1, pageSize: 50 }, manager)).items.map((event) => event.id)).toContain(
      'internal',
    );
    expect(
      (await service.list({ page: 1, pageSize: 50, mine: true }, organizer)).items.map((event) => event.id),
    ).toEqual(['draft']);
    expect(
      (await service.list({ page: 1, pageSize: 50, q: 'hack' }, member)).items.map((event) => event.id),
    ).toEqual(['public']);
    await expect(service.get('draft', member)).rejects.toBeInstanceOf(NotFoundException);
    const detail = EventDetailSchema.parse(await service.get('public', member));
    expect(detail.reservations).toEqual([]);
  });

  it('hides reservation notes from readers who do not manage the event', async () => {
    const db = memory();
    seed(db, {
      id: 'public',
      title: 'Přednáška',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      reservations: [reservation('res-1', 'CONFIRMED', future)],
      registrations: [registration('reg-1', member.id)],
    });
    const { service } = serviceFor(db);
    expect((await service.get('public', member)).reservations[0].note).toBeNull();
    expect((await service.get('public', organizer)).reservations[0].note).toBe('Soukromá poznámka');
    expect((await service.get('public', member)).myRegistration?.userId).toBe(member.id);
  });

  it('rejects edits the caller does not own and capacity that cannot hold current participants', async () => {
    const db = memory();
    seed(db, { id: 'draft', title: 'Koncept', organizerId: organizer.id });
    seed(db, {
      id: 'full',
      title: 'Plná',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      expectedAttendees: 5,
      registrations: [registration('a', 'u1'), registration('b', 'u2')],
    });
    const { service, availability } = serviceFor(db);
    await expect(service.update('draft', { title: 'Cizí' }, member)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.update('full', { title: 'Cizí' }, member)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(db.locks).toEqual([]);
    await expect(service.update('full', { expectedAttendees: 1 }, organizer)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(availability.check).not.toHaveBeenCalled();
    expect(db.events.find((event) => event.id === 'full')?.expectedAttendees).toBe(5);
    const renamed = await service.update('draft', { title: 'Nový název' }, admin);
    expect(renamed.title).toBe('Nový název');
    expect(db.log.at(-1)).toBe('emit');
  });

  it('publishes only a draft with one confirmed reservation and emits after commit', async () => {
    const db = memory();
    const event = seed(db, {
      id: 'draft',
      title: 'Seminář',
      organizerId: organizer.id,
      reservations: [reservation('old', 'CANCELLED', past), reservation('current', 'CONFIRMED', future)],
    });
    const { service, availability, bus } = serviceFor(db);
    const published = await service.publish(event.id, organizer);
    expect(published).toMatchObject({ status: 'PUBLISHED', registrationOpen: true });
    expect(availability.check).toHaveBeenCalledWith(
      expect.objectContaining({ ignoreReservationId: 'current', roomId: 'room-1', expectedAttendees: 10 }),
      organizer,
      expect.anything(),
    );
    expect(db.locks).toEqual([`event:${event.id}`, 'room:room-1']);
    expect(db.log).toEqual(['begin', 'audit', 'commit', 'emit']);
    expect(bus.emitAsync).toHaveBeenCalledWith(
      'event.updated',
      expect.objectContaining({ name: 'event.updated' }),
    );
    await expect(service.publish(event.id, organizer)).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not publish without a confirmed reservation or when the room check fails', async () => {
    const db = memory();
    seed(db, { id: 'empty', title: 'Bez místnosti', organizerId: organizer.id });
    seed(db, {
      id: 'pending',
      title: 'Čeká',
      organizerId: organizer.id,
      reservations: [reservation('pending', 'PENDING', future)],
    });
    const { service, availability } = serviceFor(db);
    await expect(service.publish('empty', organizer)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.publish('pending', organizer)).rejects.toBeInstanceOf(ConflictException);
    availability.check.mockResolvedValueOnce({
      ok: false,
      conflicts: [{ kind: 'UNVERIFIED_SCHEDULE', message: 'Rozvrh není ověřen.' }],
    });
    seed(db, {
      id: 'blocked',
      title: 'Blokovaná',
      organizerId: organizer.id,
      reservations: [reservation('confirmed', 'CONFIRMED', future, 'room-2')],
    });
    await expect(service.publish('blocked', organizer)).rejects.toSatisfy((error: ConflictException) => {
      expect(error).toBeInstanceOf(ConflictException);
      expect(error.getResponse()).toMatchObject({
        statusCode: 409,
        details: { conflicts: [expect.objectContaining({ kind: 'UNVERIFIED_SCHEDULE' })] },
      });
      return true;
    });
    expect(db.events.find((event) => event.id === 'blocked')?.status).toBe('DRAFT');
  });

  it('cancels the event, its active reservation and registrations in one transaction', async () => {
    const db = memory();
    const event = seed(db, {
      id: 'live',
      title: 'Živá',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      registrationOpen: true,
      reservations: [reservation('active', 'CONFIRMED', future), reservation('history', 'CANCELLED', past)],
      registrations: [registration('reg', member.id), registration('wait', 'other', 'WAITLISTED')],
    });
    const { service, bus } = serviceFor(db);
    const cancelled = await service.cancel(event.id, organizer);
    expect(cancelled).toMatchObject({ status: 'CANCELLED', registrationOpen: false });
    expect(db.events[0].reservations.map((item) => item.status)).toEqual(['CANCELLED', 'CANCELLED']);
    expect(db.events[0].registrations.every((item) => item.status === 'CANCELLED')).toBe(true);
    expect(db.audits.map((item) => item.entityType)).toEqual([
      'Event',
      'Reservation',
      'Registration',
      'Registration',
    ]);
    expect(db.log).toEqual([
      'begin',
      'audit',
      'audit',
      'audit',
      'audit',
      'commit',
      'emit',
      'emit',
      'emit',
      'emit',
    ]);
    expect(bus.emitAsync.mock.calls.map((call) => call[0])).toEqual([
      'event.cancelled',
      'reservation.cancelled',
      'registration.cancelled',
      'registration.cancelled',
    ]);
    const correlationIds = bus.emitAsync.mock.calls.map((call) => call[1].payload.actor.correlationId);
    expect(new Set(correlationIds).size).toBe(1);
    await expect(service.cancel(event.id, organizer)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.update(event.id, { title: 'Pozdě' }, organizer)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('returns the caller’s upcoming work and unread notifications', async () => {
    const db = memory();
    seed(db, {
      id: 'draft',
      title: 'Rozpracovaná',
      organizerId: organizer.id,
      updatedAt: new Date('2026-10-21T09:00:00.000Z'),
    });
    seed(db, {
      id: 'soon',
      title: 'Brzy',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      updatedAt: new Date('2026-10-21T11:00:00.000Z'),
      reservations: [reservation('soon', 'CONFIRMED', future)],
    });
    seed(db, {
      id: 'ended',
      title: 'Minulá',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      reservations: [reservation('ended', 'CONFIRMED', past)],
    });
    seed(db, { id: 'foreign', title: 'Cizí', organizerId: 'other', status: 'PUBLISHED' });
    seed(db, {
      id: 'joined',
      title: 'Přihlášená',
      organizerId: 'other',
      status: 'PUBLISHED',
      reservations: [reservation('joined', 'CONFIRMED', future)],
      registrations: [registration('mine', organizer.id)],
    });
    seed(db, {
      id: 'old-registration',
      title: 'Stará přihláška',
      organizerId: 'other',
      status: 'PUBLISHED',
      reservations: [reservation('old', 'CONFIRMED', past)],
      registrations: [registration('old', organizer.id)],
    });
    db.notifications.push(
      { userId: organizer.id, readAt: null },
      { userId: organizer.id, readAt: new Date() },
      { userId: member.id, readAt: null },
    );
    const { service } = serviceFor(db);
    const dashboard = await service.dashboard(organizer);
    expect(dashboard.events.map((event) => event.id).sort()).toEqual(['draft', 'soon']);
    expect(dashboard.reservations.map((reservation) => reservation.id).sort()).toEqual(['joined', 'soon']);
    expect(dashboard.registrations.map((registration) => registration.id)).toEqual(['mine']);
    expect(dashboard.unreadNotifications).toBe(1);
  });

  it.each(['BLOCK', 'UNVERIFIED_SCHEDULE', 'CAPACITY', 'INACTIVE_ROOM'] as const)(
    'does not reopen registration or append audit when availability reports %s',
    async (kind) => {
      const db = memory();
      const event = seed(db, {
        title: 'Outage',
        organizerId: organizer.id,
        status: 'PUBLISHED',
        reservations: [reservation('confirmed', 'CONFIRMED', future)],
      });
      const { service, availability, bus } = serviceFor(db);
      availability.check.mockResolvedValueOnce({ ok: false, conflicts: [{ kind, message: 'Unavailable' }] });
      await expect(service.update(event.id, { registrationOpen: true }, organizer)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(db.events[0].registrationOpen).toBe(false);
      expect(db.audits).toEqual([]);
      expect(bus.emitAsync).not.toHaveBeenCalled();
      expect(db.locks).toEqual([`event:${event.id}`, 'room:room-1']);
      expect(availability.check).toHaveBeenCalledWith(
        expect.objectContaining({ ignoreReservationId: 'confirmed', expectedAttendees: 10 }),
        organizer,
        expect.anything(),
      );
    },
  );

  it.each(['none', 'pending', 'multiple'])(
    'requires one CONFIRMED reservation when reopening (%s)',
    async (state) => {
      const db = memory();
      const bookings =
        state === 'none'
          ? []
          : state === 'pending'
            ? [reservation('pending', 'PENDING', future)]
            : [
                reservation('first', 'CONFIRMED', future),
                reservation('second', 'CONFIRMED', future, 'room-2'),
              ];
      const event = seed(db, {
        title: 'Invalid reservation',
        organizerId: organizer.id,
        status: 'PUBLISHED',
        reservations: bookings,
      });
      const { service, availability } = serviceFor(db);
      await expect(service.update(event.id, { registrationOpen: true }, organizer)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(availability.check).not.toHaveBeenCalled();
      expect(db.audits).toEqual([]);
      expect(event.registrationOpen).toBe(false);
    },
  );

  it('can close during an outage and reopen after recovery, checking the larger updated limit', async () => {
    const db = memory();
    const event = seed(db, {
      title: 'Recover',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      registrationOpen: true,
      reservations: [reservation('confirmed', 'CONFIRMED', future)],
    });
    const { service, availability } = serviceFor(db);
    expect((await service.update(event.id, { registrationOpen: false }, organizer)).registrationOpen).toBe(
      false,
    );
    expect(availability.check).not.toHaveBeenCalled();
    expect(
      (await service.update(event.id, { registrationOpen: true, capacityLimit: 20 }, organizer))
        .registrationOpen,
    ).toBe(true);
    expect(availability.check).toHaveBeenCalledWith(
      expect.objectContaining({ expectedAttendees: 20 }),
      organizer,
      expect.anything(),
    );
    expect(db.log.indexOf('emit')).toBeGreaterThan(db.log.indexOf('commit'));
  });

  it('does not fail a committed change when an event listener rejects', async () => {
    const db = memory();
    const event = seed(db, { title: 'Before', organizerId: organizer.id });
    const { service, bus } = serviceFor(db);
    bus.emitAsync.mockRejectedValueOnce(new Error('Listener failed'));
    expect((await service.update(event.id, { title: 'After' }, organizer)).title).toBe('After');
    expect(db.events[0].title).toBe('After');
    expect(db.audits).toHaveLength(1);
    expect(db.log).not.toContain('rollback');
  });
});
