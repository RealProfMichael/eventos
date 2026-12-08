import { EventEmitter2 } from '@nestjs/event-emitter';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { AvailabilityService } from '../availability/availability.service';
import { ReservationsService } from './reservations.service';
import { AuditService } from '../audit/audit.service';

const actor = { id: 'owner', name: 'Owner', email: 'owner@example.test', role: 'ORGANIZER' as const };
function fixture(failAudit = false) {
  let committed = false;
  const startsAt = new Date(Date.now() + 86_400_000),
    endsAt = new Date(Date.now() + 90_000_000);
  const row = {
    id: 'reservation',
    eventId: 'event',
    roomId: 'room',
    startsAt,
    endsAt,
    status: 'CONFIRMED',
    requestedById: actor.id,
    decidedById: null,
    decidedAt: null,
    note: null,
  };
  const pending = {
    ...row,
    status: 'PENDING',
    note: 'Poznámka vlastníka',
    event: { organizerId: actor.id, status: 'DRAFT' },
  };
  const tx = {
    notificationMessage: { createMany: vi.fn() },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    $queryRaw: vi.fn().mockResolvedValue([]),
    event: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'event',
        title: 'Test event',
        registrations: [],
        organizerId: actor.id,
        status: 'DRAFT',
        expectedAttendees: 10,
        capacityLimit: null,
        registrationOpen: false,
      }),
    },
    reservation: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue(row),
      findUnique: vi.fn().mockResolvedValue(pending),
      update: vi.fn().mockImplementation(({ data }) => ({ ...pending, ...data })),
    },
    registration: { count: vi.fn().mockResolvedValue(0) },
    room: { findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'room', requiresApproval: false }) },
    auditLog: {
      create: failAudit
        ? vi.fn().mockRejectedValue(new Error('audit unavailable'))
        : vi.fn().mockResolvedValue({ id: 'audit-id', createdAt: new Date() }),
    },
  };
  const prisma = {
    reservation: tx.reservation,
    $transaction: async (run: (value: typeof tx) => Promise<unknown>) => {
      const result = await run(tx);
      committed = true;
      return result;
    },
  } as unknown as PrismaService;
  const availability = {
    check: vi.fn().mockResolvedValue({ ok: true, conflicts: [] }),
  } as unknown as AvailabilityService;
  const bus = new EventEmitter2();
  const service = new ReservationsService(prisma, availability, bus, new AuditService(prisma));
  return {
    service,
    bus,
    committed: () => committed,
    input: {
      eventId: 'event',
      roomId: 'room',
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    },
  };
}

describe('reservation event commit boundary', () => {
  it.each(['sync', 'async'])(
    'publishes after commit and a %s listener failure cannot fail the write',
    async (mode) => {
      const f = fixture();
      const observations: unknown[] = [];
      const listener = vi.fn((event: { id: string; payload: { actor: { type: string } } }) => {
        observations.push({ committed: f.committed(), id: event.id, actorType: event.payload.actor.type });
        if (mode === 'async') return Promise.reject(new Error('notification delivery failed'));
        throw new Error('notification delivery failed');
      });
      f.bus.on('reservation.created', listener);
      expect((await f.service.create(f.input, actor)).status).toBe('CONFIRMED');
      expect(listener).toHaveBeenCalledOnce();
      // Assert outside the throwing listener: the service deliberately catches its errors.
      expect(observations).toEqual([{ committed: true, id: 'audit-id', actorType: 'USER' }]);
    },
  );

  it('does not publish from a failed transaction', async () => {
    const f = fixture(true);
    const listener = vi.fn();
    f.bus.on('reservation.created', listener);
    await expect(f.service.create(f.input, actor)).rejects.toThrow('audit unavailable');
    expect(f.committed()).toBe(false);
    expect(listener).not.toHaveBeenCalled();
  });

  it('publishes a rejection after commit with status and without private text', async () => {
    const f = fixture();
    const listener = vi.fn((event) => ({ committed: f.committed(), event }));
    f.bus.on('reservation.rejected', listener);
    const manager = { ...actor, id: 'manager', role: 'SPACE_MANAGER' as const };
    const result = await f.service.decide('reservation', 'rejected', { reason: 'Interní důvod' }, manager);
    expect(result).toMatchObject({ status: 'REJECTED', note: null, decidedById: manager.id });
    expect(listener).toHaveBeenCalledOnce();
    const observation = listener.mock.results[0].value;
    expect(observation).toMatchObject({
      committed: true,
      event: {
        id: 'audit-id',
        payload: { changes: { status: { before: 'PENDING', after: 'REJECTED' } } },
      },
    });
    expect(JSON.stringify(observation)).not.toMatch(/Poznámka vlastníka|Interní důvod/);
  });
});
