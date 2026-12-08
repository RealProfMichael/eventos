import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AdminRoom, AdminRoomQuery, AdminRoomUpdate } from '@eventos/shared';
import { Prisma } from '@prisma/client';
import { campusBuildingScope } from '../../common/campus-scope';
import type { AuthUser } from '../../common/auth/decorators';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';
import { AuditService } from '../audit/audit.service';
import { toRoomDto } from './catalog.service';

type CatalogRow = Prisma.RoomGetPayload<{ include: { building: true } }>;

function toAdminRoom(row: CatalogRow): AdminRoom {
  return {
    ...toRoomDto(row),
    catalogActive: row.isActive,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    approvalOverride: row.approvalOverride,
  };
}

@Injectable()
export class AdminRoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  list({ q, status, page, pageSize }: AdminRoomQuery) {
    const active: Prisma.RoomWhereInput = { isActive: true, archivedAt: null };
    const scope = campusBuildingScope();
    const where: Prisma.RoomWhereInput = {
      ...(status === 'ACTIVE' ? active : status === 'INACTIVE' ? { NOT: active } : {}),
      ...(scope && { building: { code: { in: scope } } }),
      ...(q && {
        OR: [
          { code: { contains: q, mode: 'insensitive' } },
          { building: { code: { equals: q, mode: 'insensitive' } } },
        ],
      }),
    };
    return this.prisma.$transaction(
      async (tx) => {
        const total = await tx.room.count({ where });
        const current = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
        const rows = await tx.room.findMany({
          where,
          include: { building: true },
          orderBy: [{ building: { code: 'asc' } }, { code: 'asc' }, { id: 'asc' }],
          skip: (current - 1) * pageSize,
          take: pageSize,
        });
        return { items: rows.map(toAdminRoom), total, page: current, pageSize };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  update(id: string, change: AdminRoomUpdate, actor: AuthUser) {
    return withResourceLocks(this.prisma, [`room:${id}`], async (tx) => {
      const admin = await tx.user.findUnique({
        where: { id: actor.id },
        select: { role: true, disabledAt: true },
      });
      if (admin?.role !== 'ADMIN' || admin.disabledAt)
        throw new ForbiddenException('Místnosti může spravovat pouze aktivní administrátor.');
      const before = await tx.room.findUnique({ where: { id }, include: { building: true } });
      if (!before) throw new NotFoundException('Místnost nenalezena.');
      const data: Prisma.RoomUpdateInput = {};
      if (change.archived === true && !before.archivedAt) {
        const active = await tx.reservation.count({
          where: { roomId: id, endsAt: { gt: new Date() }, status: { in: ['PENDING', 'CONFIRMED'] } },
        });
        if (active) throw new ConflictException('Nejdřív přesuňte nebo zrušte aktivní rezervace místnosti.');
        data.archivedAt = new Date();
      }
      if (change.archived === false && before.archivedAt) data.archivedAt = null;
      if (change.approvalOverride !== undefined && change.approvalOverride !== before.approvalOverride)
        data.approvalOverride = change.approvalOverride;
      if (!Object.keys(data).length) return toAdminRoom(before);
      const updated = await tx.room.update({ where: { id }, data, include: { building: true } });
      await this.audit.record(tx, actor, {
        entityType: 'Room',
        entityId: id,
        action: 'room_settings_changed',
        changes: {
          archived: { before: !!before.archivedAt, after: !!updated.archivedAt },
          requiresApproval: {
            before: toRoomDto(before).requiresApproval,
            after: toRoomDto(updated).requiresApproval,
          },
          approvalOverride: { before: before.approvalOverride, after: updated.approvalOverride },
        },
      });
      return toAdminRoom(updated);
    });
  }
}
