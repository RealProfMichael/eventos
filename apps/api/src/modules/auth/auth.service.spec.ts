import { ConflictException, ForbiddenException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../common/prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService first-admin bootstrap', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('keeps the public bootstrap disabled unless explicitly enabled', async () => {
    vi.stubEnv('ADMIN_BOOTSTRAP_ENABLED', 'false');
    const prisma = {
      user: { findFirst: vi.fn() },
      $transaction: vi.fn(),
    } as unknown as PrismaService;
    const service = new AuthService(prisma, {} as never);

    expect(await service.bootstrapStatus()).toEqual({ required: false });
    await expect(
      service.bootstrapAdmin({
        email: 'admin@example.test',
        name: 'Local Admin',
        password: 'StrongPassword123!',
        bootstrapToken: 'integration-bootstrap-secret-32-characters',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('creates exactly one administrator with supplied credentials', async () => {
    vi.stubEnv('ADMIN_BOOTSTRAP_ENABLED', 'true');
    vi.stubEnv('ADMIN_BOOTSTRAP_TOKEN', 'integration-bootstrap-secret-32-characters');
    let activeAdmin: Record<string, unknown> | null = null;
    const savedUser = {
      id: 'first-admin',
      email: 'admin@example.test',
      name: 'Local Admin',
      role: 'ADMIN' as const,
      sessionVersion: 0,
    };
    const tx = {
      $queryRaw: vi.fn(),
      user: {
        findFirst: vi.fn(async () => activeAdmin),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          activeAdmin = { id: savedUser.id };
          expect(data.role).toBe('ADMIN');
          expect(data.email).toBe('admin@example.test');
          expect(data.passwordHash).not.toBe('StrongPassword123!');
          return savedUser;
        }),
      },
    };
    const prisma = {
      user: { findFirst: vi.fn(async () => activeAdmin) },
      $transaction: vi.fn((work: (client: typeof tx) => Promise<unknown>) => work(tx)),
    } as unknown as PrismaService;
    const jwt = { signAsync: vi.fn(async () => 'signed-token') } as never;
    const service = new AuthService(prisma, jwt);
    const input = {
      email: 'Admin@Example.Test',
      name: 'Local Admin',
      password: 'StrongPassword123!',
      bootstrapToken: 'integration-bootstrap-secret-32-characters',
    };

    expect(await service.bootstrapStatus()).toEqual({ required: true });
    await expect(
      service.bootstrapAdmin({ ...input, bootstrapToken: 'wrong-bootstrap-secret-32-characters' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    const result = await service.bootstrapAdmin(input);
    expect(result).toEqual({
      accessToken: 'signed-token',
      user: { id: savedUser.id, email: savedUser.email, name: savedUser.name, role: 'ADMIN' },
    });
    expect(tx.$queryRaw).toHaveBeenCalledOnce();
    expect(await service.bootstrapStatus()).toEqual({ required: false });
    await expect(service.bootstrapAdmin(input)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.create).toHaveBeenCalledOnce();
  });
});
