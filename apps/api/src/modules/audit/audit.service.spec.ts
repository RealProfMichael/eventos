import { ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../common/auth/decorators';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from './audit.service';

const user: AuthUser = { id: 'owner', email: 'owner@example.test', name: 'Owner', role: 'ORGANIZER' };
const change = { entityType: 'Event', entityId: 'event', action: 'updated', changes: { title: 'New' } };

function fixture(executed = false) {
  const tx = {
    auditLog: { create: vi.fn().mockResolvedValue({ id: 'log' }) },
    aiAction: { findFirst: vi.fn().mockResolvedValue(executed ? { id: 'action' } : null) },
  };
  return {
    tx,
    service: new AuditService({} as PrismaService),
    client: tx as unknown as Prisma.TransactionClient,
  };
}

describe('server audit attribution', () => {
  it('cannot override the authenticated USER through extra change or actor fields', async () => {
    const f = fixture();
    const spoofed = { ...user, type: 'AI', actionId: 'fake' };
    await f.service.record(f.client, spoofed, {
      ...change,
      actorId: 'foreign',
      actorType: 'AI',
    } as typeof change);
    expect(f.tx.auditLog.create).toHaveBeenCalledWith({
      data: { ...change, actorId: user.id, actorType: 'USER' },
    });
    expect(f.tx.aiAction.findFirst).not.toHaveBeenCalled();
  });

  it('requires a server action matching owner and EXECUTED state for AI', async () => {
    const f = fixture();
    await expect(
      f.service.record(f.client, { type: 'AI', userId: user.id, actionId: 'action' }, change),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(f.tx.aiAction.findFirst).toHaveBeenCalledWith({
      where: { id: 'action', userId: user.id, status: 'EXECUTED' },
      select: { id: true },
    });
    expect(f.tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('records confirmed AI and server SYSTEM using the supplied transaction', async () => {
    const f = fixture(true);
    await f.service.record(f.client, { type: 'AI', userId: user.id, actionId: 'action' }, change);
    expect(f.tx.auditLog.create).toHaveBeenLastCalledWith({
      data: { ...change, actorId: user.id, actorType: 'AI' },
    });
    await f.service.record(f.client, { type: 'SYSTEM' }, change);
    expect(f.tx.auditLog.create).toHaveBeenLastCalledWith({
      data: { ...change, actorId: null, actorType: 'SYSTEM' },
    });
  });
});
