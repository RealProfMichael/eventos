import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  AdminCreateUser,
  AdminUser,
  AdminUserSearch,
  CreateEventGroup,
  UpdateEventGroupMembership,
  UpdateUserRole,
} from '@eventos/shared';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { BCRYPT_ROUNDS } from '../auth/auth.service';
import type { AuthUser } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';
import { AuditService } from '../audit/audit.service';

// Select only public DTO fields; never expose password hashes.
const userSelect = { id: true, email: true, name: true, role: true, disabledAt: true } as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<AdminUser[]> {
    const rows = await this.prisma.user.findMany({
      where: { removedAt: null },
      select: userSelect,
      orderBy: [{ email: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toAdminUser);
  }

  search({ q, page, pageSize }: AdminUserSearch) {
    const where: Prisma.UserWhereInput = {
      removedAt: null,
      ...(q && {
        OR: [{ name: { contains: q, mode: 'insensitive' } }, { email: { contains: q, mode: 'insensitive' } }],
      }),
    };
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.user.count({ where });
        const current = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
        const rows = await tx.user.findMany({
          where,
          select: { ...userSelect, eventGroups: { select: { groupId: true } } },
          orderBy: [{ email: 'asc' }, { id: 'asc' }],
          skip: (current - 1) * pageSize,
          take: pageSize,
        });
        return {
          items: rows.map(({ eventGroups, ...row }) => ({
            ...toAdminUser(row),
            groupIds: eventGroups.map(({ groupId }) => groupId),
          })),
          total,
          page: current,
          pageSize,
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  listEventGroups(actor: AuthUser) {
    return this.prisma.eventGroup.findMany({
      where: actor.role === 'ADMIN' ? {} : { members: { some: { userId: actor.id } } },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  }

  async createEventGroup(input: CreateEventGroup, actor: AuthUser) {
    try {
      return await withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
        await this.assertAdmin(tx, actor);
        const group = await tx.eventGroup.create({ data: input });
        await this.audit.record(tx, actor, {
          entityType: 'EventGroup',
          entityId: group.id,
          action: 'event_group_created',
          changes: { name: { after: group.name } },
        });
        return group;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Skupina s tímto názvem už existuje.');
      throw error;
    }
  }

  async renameEventGroup(id: string, input: CreateEventGroup, actor: AuthUser) {
    try {
      return await withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
        await this.assertAdmin(tx, actor);
        const before = await tx.eventGroup.findUnique({ where: { id } });
        if (!before) throw new NotFoundException('Skupina nenalezena.');
        if (before.name === input.name) return before;
        const group = await tx.eventGroup.update({ where: { id }, data: input });
        await this.audit.record(tx, actor, {
          entityType: 'EventGroup',
          entityId: id,
          action: 'event_group_renamed',
          changes: { name: { before: before.name, after: group.name } },
        });
        return group;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Skupina s tímto názvem už existuje.');
      throw error;
    }
  }

  async removeEventGroup(id: string, actor: AuthUser) {
    try {
      return await withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
        await this.assertAdmin(tx, actor);
        // The foreign key prevents deletion while any event still references this audience.
        const group = await tx.eventGroup.delete({ where: { id } });
        await this.audit.record(tx, actor, {
          entityType: 'EventGroup',
          entityId: id,
          action: 'event_group_deleted',
          changes: { name: { before: group.name } },
        });
        return { removed: true as const };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003')
          throw new ConflictException(
            'Skupinu používá některá akce nebo její historie. Skupinu můžete přejmenovat.',
          );
        if (error.code === 'P2025') throw new NotFoundException('Skupina nenalezena.');
      }
      throw error;
    }
  }

  updateEventGroupMembership(id: string, { groupId, member }: UpdateEventGroupMembership, actor: AuthUser) {
    return withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
      await this.assertAdmin(tx, actor);
      const user = await this.find(tx, id);
      const group = await tx.eventGroup.findUnique({ where: { id: groupId } });
      if (!group) throw new NotFoundException('Skupina nenalezena.');
      const membership = { groupId, userId: id };
      const changed = member
        ? await tx.eventGroupMember.createMany({ data: [membership], skipDuplicates: true })
        : await tx.eventGroupMember.deleteMany({ where: membership });
      if (changed.count) {
        await this.audit.record(tx, actor, {
          entityType: 'User',
          entityId: id,
          action: 'event_group_membership_changed',
          changes: { group: { before: member ? null : group.name, after: member ? group.name : null } },
        });
      }
      const groups = await tx.eventGroupMember.findMany({ where: { userId: id }, select: { groupId: true } });
      return { ...toAdminUser(user), groupIds: groups.map((row) => row.groupId) };
    });
  }

  async create(input: AdminCreateUser, actor: AuthUser): Promise<AdminUser> {
    const { password, groupId, ...inputFields } = input;
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    try {
      return await withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
        await this.assertAdmin(tx, actor);
        const group = groupId ? await tx.eventGroup.findUnique({ where: { id: groupId } }) : null;
        if (groupId && !group) throw new NotFoundException('Skupina nenalezena.');
        const user = await tx.user.create({
          data: {
            ...inputFields,
            email: input.email.toLowerCase(),
            passwordHash,
            ...(group ? { eventGroups: { create: { groupId: group.id } } } : {}),
          },
          select: userSelect,
        });
        await this.audit.record(tx, actor, {
          entityType: 'User',
          entityId: user.id,
          action: 'account_created',
          changes: { role: { after: user.role }, ...(group ? { group: { after: group.name } } : {}) },
        });
        return { ...toAdminUser(user), ...(group ? { groupIds: [group.id] } : {}) };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Účet s tímto e-mailem už existuje.');
      throw error;
    }
  }

  async updateEmail(id: string, email: string, actor: AuthUser): Promise<AdminUser> {
    try {
      return await withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
        await this.assertAdmin(tx, actor);
        const account = await this.find(tx, id);
        if (account.email === email) return toAdminUser(account);
        const updated = await tx.user.update({
          where: { id },
          data: {
            email,
            sessionVersion: { increment: 1 },
            passwordResetHash: null,
            passwordResetExpiresAt: null,
          },
          select: userSelect,
        });
        await this.audit.record(tx, actor, {
          entityType: 'User',
          entityId: id,
          action: 'email_changed',
          changes: {},
        });
        return toAdminUser(updated);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Účet s tímto e-mailem už existuje.');
      throw error;
    }
  }

  async remove(id: string, actor: AuthUser) {
    return withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
      await this.assertAdmin(tx, actor);
      this.assertOtherAccount(id, actor);
      await this.find(tx, id);
      const now = new Date();
      // Keep the foreign key for past events and audit while erasing the login identity.
      await tx.user.update({
        where: { id },
        data: {
          name: 'Zrušený účet',
          email: `${randomUUID()}@removed.invalid`,
          passwordHash: '',
          disabledAt: now,
          removedAt: now,
          role: 'MEMBER',
          sessionVersion: { increment: 1 },
          passwordResetHash: null,
          passwordResetExpiresAt: null,
        },
      });
      await tx.notification.deleteMany({ where: { userId: id } });
      await tx.eventGroupMember.deleteMany({ where: { userId: id } });
      await tx.aiAction.deleteMany({ where: { userId: id } });
      await this.audit.record(tx, actor, {
        entityType: 'User',
        entityId: id,
        action: 'account_removed',
        changes: {},
      });
      return { removed: true as const };
    });
  }

  async setActive(id: string, active: boolean, actor: AuthUser): Promise<AdminUser> {
    return withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
      await this.assertAdmin(tx, actor);
      this.assertOtherAccount(id, actor);
      const current = await this.find(tx, id);
      if (active === !current.disabledAt) return toAdminUser(current);
      const user = await tx.user.update({
        where: { id },
        data: {
          disabledAt: active ? null : new Date(),
          sessionVersion: { increment: 1 },
          passwordResetHash: null,
          passwordResetExpiresAt: null,
        },
        select: userSelect,
      });
      await this.audit.record(tx, actor, {
        entityType: 'User',
        entityId: id,
        action: active ? 'account_reactivated' : 'account_disabled',
        changes: { active: { before: !active, after: active } },
      });
      return toAdminUser(user);
    });
  }

  async resetPassword(id: string, password: string, actor: AuthUser): Promise<AdminUser> {
    this.assertOtherAccount(id, actor);
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    return withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
      await this.assertAdmin(tx, actor);
      await this.find(tx, id);
      const user = await tx.user.update({
        where: { id },
        data: {
          passwordHash,
          sessionVersion: { increment: 1 },
          passwordResetHash: null,
          passwordResetExpiresAt: null,
        },
        select: userSelect,
      });
      await this.audit.record(tx, actor, {
        entityType: 'User',
        entityId: id,
        action: 'password_reset',
        changes: {},
      });
      return toAdminUser(user);
    });
  }

  async updateRole(id: string, { role }: UpdateUserRole, actor: AuthUser): Promise<AdminUser> {
    return withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
      await this.assertAdmin(tx, actor);
      const before = await this.find(tx, id);
      if (before.role === role) return toAdminUser(before);
      if (actor.id === id) throw new ConflictException('Roli vlastního účtu může změnit jiný administrátor.');
      const updated = await tx.user.update({ where: { id }, data: { role }, select: userSelect });
      await this.audit.record(tx, actor, {
        entityType: 'User',
        entityId: id,
        action: 'role_changed',
        changes: { role: { before: before.role, after: role } },
      });
      return toAdminUser(updated);
    });
  }

  private async assertAdmin(tx: Prisma.TransactionClient, actor: AuthUser) {
    const admin = await tx.user.findUnique({
      where: { id: actor.id },
      select: { role: true, disabledAt: true },
    });
    if (admin?.role !== 'ADMIN' || admin.disabledAt)
      throw new ForbiddenException('Účty může spravovat pouze aktivní administrátor.');
  }

  private async find(tx: Prisma.TransactionClient, id: string) {
    const user = await tx.user.findUnique({ where: { id, removedAt: null }, select: userSelect });
    if (!user) throw new NotFoundException('Uživatel nenalezen.');
    return user;
  }

  private assertOtherAccount(id: string, actor: AuthUser) {
    if (id === actor.id)
      throw new ConflictException('Tuto operaci na vašem účtu musí provést jiný administrátor.');
  }
}

function toAdminUser(user: Prisma.UserGetPayload<{ select: typeof userSelect }>): AdminUser {
  const { disabledAt, ...dto } = user;
  return { ...dto, disabledAt: disabledAt?.toISOString() ?? null };
}
