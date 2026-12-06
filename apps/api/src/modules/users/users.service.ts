import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { UpdateUserRole, User } from '@eventos/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';

// Select only public DTO fields; never expose password hashes.
const userSelect = { id: true, email: true, name: true, role: true } as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<User[]> {
    return this.prisma.user.findMany({ select: userSelect, orderBy: [{ email: 'asc' }, { id: 'asc' }] });
  }

  updateRole(actorId: string, id: string, { role }: UpdateUserRole): Promise<User> {
    return withResourceLocks(this.prisma, ['users:roles'], async (tx) => {
      // Recheck under the shared lock so two admins cannot demote each other at the same time.
      const actor = await tx.user.findUnique({ where: { id: actorId }, select: { role: true } });
      if (actor?.role !== 'ADMIN') throw new ForbiddenException('Na tuto akci nemáte oprávnění');
      if (actorId === id && role !== 'ADMIN')
        throw new ForbiddenException('Vlastní roli ADMIN nelze odebrat');

      const user = await tx.user.findUnique({ where: { id }, select: userSelect });
      if (!user) throw new NotFoundException('Uživatel nenalezen');
      if (user.role === role) return user;

      const updated = await tx.user.update({ where: { id }, data: { role }, select: userSelect });
      await tx.auditLog.create({
        data: {
          actorId,
          actorType: 'USER',
          entityType: 'User',
          entityId: id,
          action: 'updated',
          changes: { role: { before: user.role, after: role } },
        },
      });
      return updated;
    });
  }
}
