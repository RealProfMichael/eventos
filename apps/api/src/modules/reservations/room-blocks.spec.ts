import { EventEmitter2 } from '@nestjs/event-emitter';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AvailabilityService } from '../availability/availability.service';
import { ReservationsService } from './reservations.service';

const manager = { id: 'mgr', name: 'M', email: 'm@example.test', role: 'SPACE_MANAGER' as const };
const organizer = { ...manager, id: 'org', role: 'ORGANIZER' as const };
const range = { startsAt: '2030-01-01T10:00:00.000Z', endsAt: '2030-01-01T12:00:00.000Z' };
const blockRow = {
  id: 'blk',
  roomId: 'room',
  startsAt: new Date(range.startsAt),
  endsAt: new Date(range.endsAt),
  reason: 'Výpadek proudu',
  createdById: manager.id,
  createdAt: new Date('2029-12-01T00:00:00.000Z'),
};

function fixture(roomExists = true) {
  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([]),
    room: { findUnique: vi.fn().mockResolvedValue(roomExists ? { id: 'room', isActive: true } : null) },
    roomBlock: {
      create: vi.fn().mockResolvedValue(blockRow),
      findUnique: vi.fn().mockResolvedValue(blockRow),
      delete: vi.fn().mockResolvedValue(blockRow),
    },
    reservation: {
      findMany: vi.fn(async (query: { select: { eventId?: boolean }; where: unknown }) =>
        query.select.eventId
          ? [{ eventId: 'e1' }, { eventId: 'e2' }]
          : [
              { id: 'r1', event: { id: 'e1', registrationOpen: true } },
              { id: 'r2', event: { id: 'e2', registrationOpen: false } },
            ],
      ),
    },
    event: {
      update: vi.fn(),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        title: 'Akce',
        organizerId: organizer.id,
        registrations: [],
      })),
    },
    notificationMessage: { createMany: vi.fn() },
    notification: { createMany: vi.fn() },
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-id', createdAt: new Date() }) },
  };
  const prisma = {
    ...tx,
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  } as unknown as PrismaService;
  const events = new EventEmitter2();
  const service = new ReservationsService(
    prisma,
    {} as AvailabilityService,
    events,
    new AuditService(prisma),
  );
  return { tx, events, service };
}

describe('room blocks', () => {
  it('vytvoří blokaci, vrátí zasažené rezervace a emituje room.blocked', async () => {
    const { tx, events, service } = fixture();
    const handler = vi.fn();
    events.on('room.blocked', handler);
    const result = await service.createBlock({ roomId: 'room', reason: 'Výpadek proudu', ...range }, manager);
    expect(result).toEqual({ id: 'blk', affectedReservationIds: ['r1', 'r2'] });
    expect(tx.reservation.findMany.mock.calls[0]![0].where).toMatchObject({
      roomId: 'room',
      status: { in: ['PENDING', 'CONFIRMED'] },
      startsAt: { lt: blockRow.endsAt },
      endsAt: { gt: blockRow.startsAt },
    });
    expect(tx.event.update).toHaveBeenCalledExactlyOnceWith({
      where: { id: 'e1' },
      data: { registrationOpen: false },
    });
    expect(tx.auditLog.create).toHaveBeenCalledTimes(2);
    expect(tx.notification.createMany).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce());
    expect(handler.mock.calls[0]![0].payload).toMatchObject({
      blockId: 'blk',
      roomId: 'room',
      affectedReservationIds: ['r1', 'r2'],
    });
  });

  it('neexistující místnost vrátí 404 a nic nezapíše', async () => {
    const { tx, service } = fixture(false);
    await expect(
      service.createBlock({ roomId: 'room', reason: 'Výpadek proudu', ...range }, manager),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.roomBlock.create).not.toHaveBeenCalled();
  });

  it('organizátor blokaci vytvořit ani smazat nesmí', async () => {
    const { service } = fixture();
    await expect(
      service.createBlock({ roomId: 'room', reason: 'Výpadek proudu', ...range }, organizer),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.deleteBlock('blk', organizer)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('smaže blokaci a zapíše audit', async () => {
    const { tx, service } = fixture();
    await expect(service.deleteBlock('blk', manager)).resolves.toEqual({ deleted: true });
    expect(tx.roomBlock.delete).toHaveBeenCalledWith({ where: { id: 'blk' } });
    expect(tx.auditLog.create.mock.calls[0]![0].data).toMatchObject({
      entityType: 'RoomBlock',
      action: 'deleted',
    });
  });

  it('mazání neexistující blokace vrátí 404', async () => {
    const { tx, service } = fixture();
    (tx.roomBlock.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    await expect(service.deleteBlock('missing', manager)).rejects.toBeInstanceOf(NotFoundException);
  });
});
