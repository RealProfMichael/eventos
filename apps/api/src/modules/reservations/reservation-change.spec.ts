import { EventEmitter2 } from '@nestjs/event-emitter';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma/prisma.service';
import type { AvailabilityService } from '../availability/availability.service';
import { ReservationsService } from './reservations.service';

const owner = { id: 'owner', name: 'Owner', email: 'owner@example.test', role: 'ORGANIZER' as const };
const startsAt = new Date(Date.now() + 86_400_000);
const endsAt = new Date(startsAt.getTime() + 3_600_000);

function fixture({ conflict = false, approval = false, organizerId = owner.id } = {}) {
  let committed = false;
  const event = {
    id: 'event',
    organizerId,
    status: 'PUBLISHED',
    expectedAttendees: 10,
    capacityLimit: 20,
    registrationOpen: true,
  };
  const row = {
    id: 'reservation',
    eventId: 'event',
    roomId: 'room',
    startsAt,
    endsAt,
    status: 'CONFIRMED',
    requestedById: owner.id,
    decidedById: 'manager',
    decidedAt: new Date(),
    note: null as string | null,
    event,
  };
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    reservation: {
      findUnique: vi.fn().mockResolvedValue(row),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ ...row, ...data })),
    },
    registration: { count: vi.fn().mockResolvedValue(15) },
    room: { findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 'room-2', requiresApproval: approval }) },
    event: { update: vi.fn().mockResolvedValue(event) },
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-id', createdAt: new Date() }) },
  };
  const prisma = {
    reservation: { findUnique: vi.fn().mockResolvedValue(row) },
    registration: { count: vi.fn().mockResolvedValue(15) },
    $transaction: async (run: (value: typeof tx) => Promise<unknown>) => {
      const result = await run(tx);
      committed = true;
      return result;
    },
  } as unknown as PrismaService;
  const check = vi
    .fn()
    .mockResolvedValue(
      conflict
        ? { ok: false, conflicts: [{ kind: 'RESERVATION', message: 'Obsazeno' }] }
        : { ok: true, conflicts: [] },
    );
  const alternatives = vi.fn().mockResolvedValue([
    {
      room: {
        id: 'room-3',
        buildingId: 'b',
        buildingCode: 'J',
        code: 'J3',
        type: 'Učebna',
        capacity: 40,
        floor: null,
        department: null,
        note: null,
        features: [],
        requiresApproval: false,
        isActive: true,
        source: 'LOCAL',
      },
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      reasons: ['Jiná místnost ve stejném čase.'],
    },
  ]);
  const availability = { check, alternatives } as unknown as AvailabilityService;
  const bus = new EventEmitter2();
  return {
    service: new ReservationsService(prisma, availability, bus),
    bus,
    tx,
    check,
    alternatives,
    committed: () => committed,
  };
}

describe('reservation change (B-21)', () => {
  it('rechecks availability without the reservation itself and publishes reservation.changed after commit', async () => {
    const f = fixture({ approval: true });
    const seen: unknown[] = [];
    f.bus.on('reservation.changed', (event: { id: string; payload: { roomId: string } }) =>
      seen.push({ committed: f.committed(), id: event.id, roomId: event.payload.roomId }),
    );
    const changed = await f.service.change('reservation', { roomId: 'room-2' }, owner);
    expect(f.check).toHaveBeenCalledWith(
      expect.objectContaining({
        roomId: 'room-2',
        ignoreReservationId: 'reservation',
        expectedAttendees: 20,
      }),
      owner,
      f.tx,
    );
    // Schvalovaná místnost: přesun je nová žádost, staré rozhodnutí neplatí.
    expect(changed).toMatchObject({
      roomId: 'room-2',
      status: 'PENDING',
      decidedAt: null,
      decidedById: null,
    });
    expect(f.tx.event.update).toHaveBeenCalledWith({
      where: { id: 'event' },
      data: { registrationOpen: false },
    });
    expect(f.tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'changed', entityType: 'Reservation' }),
      }),
    );
    await vi.waitFor(() => expect(seen).toEqual([{ committed: true, id: 'audit-id', roomId: 'room-2' }]));
  });

  it('changes only the note without an availability check', async () => {
    const f = fixture();
    const changed = await f.service.change('reservation', { note: 'Pozn.' }, owner);
    expect(changed).toMatchObject({ note: 'Pozn.', status: 'CONFIRMED', decidedById: 'manager' });
    expect(f.check).not.toHaveBeenCalled();
    expect(f.tx.event.update).not.toHaveBeenCalled();
  });

  it('returns the unchanged reservation without audit or event for a no-op', async () => {
    const f = fixture();
    const listener = vi.fn();
    f.bus.on('reservation.changed', listener);
    await f.service.change('reservation', { roomId: 'room', startsAt: startsAt.toISOString() }, owner);
    expect(f.tx.reservation.update).not.toHaveBeenCalled();
    expect(f.tx.auditLog.create).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });

  it('answers a conflicting move with 409, the reasons and fresh alternatives (UC5 6a) without writing', async () => {
    const f = fixture({ conflict: true });
    const error = await f.service.change('reservation', { roomId: 'room-2' }, owner).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 409 });
    const details = (
      error as { getResponse(): { details: { conflicts: unknown[]; alternatives: unknown[] } } }
    ).getResponse().details;
    expect(details.conflicts).toHaveLength(1);
    expect(details.alternatives).toHaveLength(1);
    expect(f.alternatives).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'reservation', roomId: 'room' }),
      20,
    );
    expect(f.tx.reservation.update).not.toHaveBeenCalled();
    expect(f.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('still reports the conflict when the alternatives cannot be computed', async () => {
    const f = fixture({ conflict: true });
    f.alternatives.mockRejectedValue(new Error('search down'));
    const error = await f.service.change('reservation', { roomId: 'room-2' }, owner).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 409 });
    expect(
      (error as { getResponse(): { details: { alternatives: unknown[] } } }).getResponse().details
        .alternatives,
    ).toEqual([]);
  });

  it('rejects a conflicting move with 409 details and hides foreign reservations', async () => {
    await expect(
      fixture({ conflict: true }).service.change('reservation', { roomId: 'room-2' }, owner),
    ).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      fixture({ organizerId: 'someone-else' }).service.change('reservation', { note: 'x' }, owner),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      fixture().service.change(
        'reservation',
        { endsAt: new Date(startsAt.getTime() - 1).toISOString() },
        owner,
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
});
