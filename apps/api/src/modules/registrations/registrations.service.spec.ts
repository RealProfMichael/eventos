import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EventEmitter2 } from '@nestjs/event-emitter';
import type { Prisma } from '@prisma/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../common/auth/decorators';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RegistrationsService } from './registrations.service';

const member: AuthUser = { id: 'member', name: 'Member', email: 'm@test.local', role: 'MEMBER' };
type LoadedEvent = Prisma.EventGetPayload<{ include: { registrations: true; reservations: true } }>;
function fixture() {
  const event: LoadedEvent = {
    id: 'evt',
    title: 'Test event',
    description: null,
    organizerId: 'owner',
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    audienceGroupId: null,
    expectedAttendees: 1,
    capacityLimit: null,
    registrationOpen: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    registrations: [],
    reservations: [
      {
        id: 'booking',
        eventId: 'evt',
        roomId: 'room',
        status: 'CONFIRMED',
        requestedById: 'owner',
        decidedById: null,
        decidedAt: null,
        note: null,
        startsAt: new Date(Date.now() + 86_400_000),
        endsAt: new Date(Date.now() + 90_000_000),
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
  };
  const steps: string[] = [];
  const query = vi.fn(async (_sql: TemplateStringsArray, ..._values: unknown[]) => {
    steps.push('lock');
    return [];
  });
  const tx = {
    notificationMessage: { createMany: vi.fn() },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
    $queryRaw: query,
    event: { findUnique: vi.fn(async () => structuredClone(event)) },
    registration: {
      create: vi.fn(async ({ data }) => ({ id: 'new-registration', ...data })),
      update: vi.fn(async ({ where, data }) => ({
        ...event.registrations.find((row) => row.id === where.id)!,
        ...data,
      })),
    },
    auditLog: {
      create: vi.fn(async () => {
        steps.push('audit');
        return { id: 'audit', createdAt: new Date() };
      }),
    },
  };
  const prisma = {
    ...tx,
    $transaction: vi.fn(async (run) => {
      steps.push('begin');
      const result = await run(tx);
      steps.push('commit');
      return result;
    }),
  };
  const bus = {
    emitAsync: vi.fn(async (_name: string, _event: unknown) => {
      steps.push('emit');
    }),
  };
  const service = new RegistrationsService(
    prisma as unknown as PrismaService,
    new AuditService(prisma as unknown as PrismaService),
    bus as unknown as EventEmitter2,
  );
  return { event, steps, tx, prisma, bus, service };
}
const row = (
  id: string,
  userId: string,
  status: 'REGISTERED' | 'WAITLISTED' | 'CANCELLED',
  time = Date.now(),
) => ({ id, eventId: 'evt', userId, status, createdAt: new Date(time) });
afterEach(() => vi.restoreAllMocks());

describe('registrations transaction and domain events', () => {
  it('keeps the organizer outside the participant limit, including a legacy registration', async () => {
    const f = fixture();
    const owner = { ...member, id: f.event.organizerId, role: 'ORGANIZER' as const };
    f.event.registrations.push(row('old-organizer-registration', owner.id, 'REGISTERED'));
    await expect(f.service.register('evt', owner)).rejects.toThrow('Pořadatel je součástí akce');
    expect(await f.service.list('evt', owner)).toEqual([]);
    expect(await f.service.register('evt', member)).toMatchObject({ status: 'REGISTERED' });
  });
  it('locks the same event resource and emits only after audit and commit', async () => {
    const f = fixture();
    expect(await f.service.register('evt', member)).toMatchObject({
      userId: member.id,
      status: 'REGISTERED',
    });
    expect(f.tx.$queryRaw.mock.calls[0][1]).toBe('event:evt');
    expect(f.steps).toEqual(['begin', 'lock', 'audit', 'commit', 'emit']);
    expect(f.tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ actorId: member.id, actorType: 'USER', action: 'created' }),
      }),
    );
  });

  it('does not emit when the audit or transaction commit fails', async () => {
    for (const stage of ['audit', 'notification', 'commit']) {
      const f = fixture();
      if (stage === 'audit') f.tx.auditLog.create.mockRejectedValueOnce(new Error('audit failed'));
      else if (stage === 'notification')
        f.tx.notification.createMany.mockRejectedValueOnce(new Error('notification failed'));
      else
        f.prisma.$transaction.mockImplementationOnce(async (run) => {
          await run(f.tx);
          throw new Error('commit failed');
        });
      await expect(f.service.register('evt', member)).rejects.toThrow(`${stage} failed`);
      expect(f.bus.emitAsync).not.toHaveBeenCalled();
    }
  });

  it.each(['sync', 'async'])('keeps committed success when an event listener fails (%s)', async (mode) => {
    const f = fixture();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    if (mode === 'sync')
      f.bus.emitAsync.mockImplementation(() => {
        throw new Error('listener failed');
      });
    else f.bus.emitAsync.mockRejectedValue(new Error('listener failed'));
    await expect(f.service.register('evt', member)).resolves.toMatchObject({ status: 'REGISTERED' });
  });

  it('replays without resetting the queue timestamp, writing audit or emitting again', async () => {
    const f = fixture();
    f.event.registrations.push(row('existing', member.id, 'WAITLISTED', 1234));
    expect(await f.service.register('evt', member)).toMatchObject({
      id: 'existing',
      status: 'WAITLISTED',
      createdAt: new Date(1234).toISOString(),
    });
    expect(f.tx.registration.create).not.toHaveBeenCalled();
    expect(f.tx.registration.update).not.toHaveBeenCalled();
    expect(f.bus.emitAsync).not.toHaveBeenCalled();
  });

  it('rejoins a cancelled row at the end even when the clock has not advanced', async () => {
    const f = fixture();
    const futureTime = Date.now() + 1000;
    f.event.registrations.push(
      row('old', member.id, 'CANCELLED'),
      row('occupant', 'other', 'REGISTERED'),
      row('waiting', 'waiter', 'WAITLISTED', futureTime),
    );
    const result = await f.service.register('evt', member);
    expect(result).toMatchObject({ id: 'old', status: 'WAITLISTED' });
    expect(Date.parse(result.createdAt)).toBe(futureTime + 1);
  });

  it('cancels and audits FIFO promotion in the same transaction with admissions closed', async () => {
    const f = fixture();
    f.event.registrationOpen = false;
    f.event.registrations.push(
      row('current', member.id, 'REGISTERED'),
      row('z', 'last', 'WAITLISTED', 1234),
      row('a', 'first', 'WAITLISTED', 1234),
    );
    expect(await f.service.unregister('evt', member)).toMatchObject({ status: 'CANCELLED' });
    expect(f.tx.registration.update.mock.calls.map(([input]) => input.where.id)).toEqual(['current', 'a']);
    expect(f.steps).toEqual(['begin', 'lock', 'audit', 'audit', 'commit', 'emit', 'emit']);
    expect(f.bus.emitAsync.mock.calls[1][1]).toMatchObject({
      name: 'registration.created',
      payload: { userId: 'first', actor: { userId: member.id } },
    });
  });

  it('hides participants from members and foreign managers but permits owner/admin', async () => {
    const f = fixture();
    for (const actor of [member, { ...member, role: 'SPACE_MANAGER' as const }])
      await expect(f.service.list('evt', actor)).rejects.toBeInstanceOf(NotFoundException);
    for (const actor of [
      { ...member, id: 'owner' },
      { ...member, role: 'ADMIN' as const },
    ])
      await expect(f.service.list('evt', actor)).resolves.toEqual([]);
  });

  it('rejects a closed admission before writes, and hides inaccessible internal events', async () => {
    const f = fixture();
    f.event.registrationOpen = false;
    await expect(f.service.register('evt', member)).rejects.toBeInstanceOf(ConflictException);
    f.event.visibility = 'INTERNAL';
    await expect(f.service.register('evt', member)).rejects.toBeInstanceOf(NotFoundException);
    expect(f.tx.auditLog.create).not.toHaveBeenCalled();
  });
});
