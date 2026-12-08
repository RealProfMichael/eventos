import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import type { DomainEvent } from '@eventos/shared';
import { persistDomainNotifications } from './notification-writer';

describe('transactional notification allowlist', () => {
  const message: DomainEvent<'reservation.created'> = {
    id: 'durable-event',
    name: 'reservation.created',
    occurredAt: new Date().toISOString(),
    payload: {
      actor: { userId: 'owner', name: 'Pořadatel', type: 'USER', correlationId: 'correlation' },
      eventId: 'event',
      reservationId: 'reservation',
      roomId: 'room',
      startsAt: '2030-01-01T10:00:00Z',
      endsAt: '2030-01-01T11:00:00Z',
      changes: { reservation: { before: null, after: { note: 'PRIVATE_NOTE_NEVER_SEND' } } },
    },
  };
  function fixture() {
    const tx = {
      event: {
        findUnique: vi.fn().mockResolvedValue({
          id: 'event',
          title: 'Public title',
          organizerId: 'owner',
          registrations: [
            { userId: 'member', status: 'REGISTERED' },
            { userId: 'cancelled', status: 'CANCELLED' },
          ],
        }),
      },
      notificationMessage: { createMany: vi.fn() },
      notification: { createMany: vi.fn().mockResolvedValue({ count: 2 }) },
    };
    return { tx, client: tx as unknown as Prisma.TransactionClient };
  }
  it('selects allowed fields, recipients and a stable deduplication key', async () => {
    const f = fixture();
    await persistDomainNotifications(f.client, message);
    const call = f.tx.notification.createMany.mock.calls[0][0];
    expect(call.skipDuplicates).toBe(true);
    expect(call.data.map((row: { userId: string }) => row.userId)).toEqual(['owner', 'member']);
    const stored = f.tx.notificationMessage.createMany.mock.calls[0][0].data[0];
    expect(JSON.stringify(stored)).not.toContain('PRIVATE_NOTE_NEVER_SEND');
    expect(stored.body).toContain('Provedl/a Pořadatel');
    expect(call.data[0]).toMatchObject({
      dedupeKey: message.id,
      messageId: stored.id,
    });
  });
  it('propagates storage errors so the source transaction cannot return success', async () => {
    const f = fixture();
    f.tx.notification.createMany.mockRejectedValueOnce(new Error('storage failed'));
    await expect(persistDomainNotifications(f.client, message)).rejects.toThrow('storage failed');
  });
  it('fans out durable STAG changes per affected event without a private payload', async () => {
    const f = fixture();
    const tx = { ...f.tx, reservation: { findMany: vi.fn().mockResolvedValue([{ eventId: 'event' }]) } };
    await persistDomainNotifications(tx as unknown as Prisma.TransactionClient, {
      id: 'sync:run',
      name: 'stag.sync.finished',
      occurredAt: new Date().toISOString(),
      payload: { syncRunId: 'run', roomIds: ['room'], affectedReservationIds: ['reservation'] },
    });
    expect(f.tx.notification.createMany.mock.calls[0][0].data[0]).toMatchObject({
      dedupeKey: 'sync:run:event:event',
    });
    expect(f.tx.notificationMessage.createMany.mock.calls[0][0].data[0]).toMatchObject({
      type: 'stag.sync.finished',
      body: expect.stringContaining('Provedl systém EventOS'),
    });
  });
});
