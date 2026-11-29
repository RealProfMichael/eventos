import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { UpdateUserRole, User } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';
import { AuditService } from '../audit/audit.service';

// Select only public DTO fields; never expose password hashes.
const userSelect = { id: true, email: true, name: true, role: true } as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list(): Promise<User[]> {
    return this.prisma.user.findMany({ select: userSelect, orderBy: [{ email: 'asc' }, { id: 'asc' }] });
  }

  async updateRole(id: string, { role }: UpdateUserRole, actor: AuthUser): Promise<User> {
    return withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
      const admin = await tx.user.findUnique({ where: { id: actor.id }, select: { role: true } });
      if (admin?.role !== 'ADMIN') throw new ForbiddenException('Spravovat role může pouze administrátor.');
      const before = await tx.user.findUnique({ where: { id }, select: userSelect });
      if (!before) throw new NotFoundException('Uživatel nenalezen');
      if (before.role === role) return before;
      if (actor.id === id) throw new ConflictException('Roli vlastního účtu může změnit jiný administrátor.');
      const updated = await tx.user.update({ where: { id }, data: { role }, select: userSelect });
      await this.audit.record(tx, actor, {
        entityType: 'User',
        entityId: id,
        action: 'role_changed',
        changes: { role: { before: before.role, after: role } },
      });
      return updated;
    });
  }
}
