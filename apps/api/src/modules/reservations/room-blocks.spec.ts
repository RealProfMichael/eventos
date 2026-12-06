import { EventEmitter2 } from '@nestjs/event-emitter';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma/prisma.service';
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
    room: { findUnique: vi.fn().mockResolvedValue(roomExists ? { id: 'room' } : null) },
    roomBlock: {
      create: vi.fn().mockResolvedValue(blockRow),
      findUnique: vi.fn().mockResolvedValue(blockRow),
      delete: vi.fn().mockResolvedValue(blockRow),
    },
    reservation: {
      findMany: vi.fn().mockResolvedValue([
        { id: 'r1', eventId: 'open-event' },
        { id: 'r2', eventId: 'closed-event' },
      ]),
    },
    event: {
      // Jen akce s otevřeným přihlašováním (dotaz filtruje registrationOpen: true).
      findMany: vi.fn().mockResolvedValue([{ id: 'open-event', registrationOpen: true }]),
      update: vi.fn().mockResolvedValue({}),
    },
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'audit-id', createdAt: new Date() }) },
  };
  const prisma = {
    ...tx,
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  } as unknown as PrismaService;
  const events = new EventEmitter2();
  const service = new ReservationsService(prisma, {} as AvailabilityService, events);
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
    expect(tx.auditLog.create.mock.calls[0]![0].data).toMatchObject({
      entityType: 'RoomBlock',
      action: 'created',
    });
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce());
    expect(handler.mock.calls[0]![0].payload).toMatchObject({
      blockId: 'blk',
      roomId: 'room',
      affectedReservationIds: ['r1', 'r2'],
    });
  });

  it('zavře přihlašování zasažených akcí s auditem a zamkne místnost i akce (UC5 *a)', async () => {
    const { tx, service } = fixture();
    await service.createBlock({ roomId: 'room', reason: 'Výpadek proudu', ...range }, manager);
    expect(tx.event.findMany.mock.calls[0]![0].where).toEqual({
      id: { in: ['open-event', 'closed-event'] },
      registrationOpen: true,
    });
    expect(tx.event.update).toHaveBeenCalledOnce();
    expect(tx.event.update).toHaveBeenCalledWith({
      where: { id: 'open-event' },
      data: { registrationOpen: false },
    });
    expect(tx.auditLog.create.mock.calls[1]![0].data).toMatchObject({
      entityType: 'Event',
      entityId: 'open-event',
      action: 'updated',
      changes: { registrationOpen: { before: true, after: false } },
    });
    // Advisory zámky: místnost a obě zasažené akce (pořadí řadí withResourceLocks).
    const keys = tx.$queryRaw.mock.calls.map((call) => call[1]);
    expect(keys).toEqual(['event:closed-event', 'event:open-event', 'room:room']);
  });

  it('zkusí to znovu, když se zasažené akce mezi odhadem a zamčením změní', async () => {
    const { tx, service } = fixture();
    tx.reservation.findMany
      .mockResolvedValueOnce([]) // odhad před zámky: nic
      .mockResolvedValueOnce([{ id: 'r9', eventId: 'late-event' }]) // pod zámky: nová rezervace
      .mockResolvedValueOnce([{ id: 'r9', eventId: 'late-event' }]) // druhý odhad
      .mockResolvedValueOnce([{ id: 'r9', eventId: 'late-event' }]); // pod zámky
    const result = await service.createBlock({ roomId: 'room', reason: 'Výpadek proudu', ...range }, manager);
    expect(result.affectedReservationIds).toEqual(['r9']);
    expect(tx.roomBlock.create).toHaveBeenCalledOnce();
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
