import { Injectable, NotFoundException } from '@nestjs/common';
import type { UpdateUserRole, User } from '@eventos/shared';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

// Select only public DTO fields; never expose password hashes.
const userSelect = { id: true, email: true, name: true, role: true } as const;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<User[]> {
    return this.prisma.user.findMany({ select: userSelect, orderBy: [{ email: 'asc' }, { id: 'asc' }] });
  }

  async updateRole(id: string, { role }: UpdateUserRole): Promise<User> {
    try {
      return await this.prisma.user.update({ where: { id }, data: { role }, select: userSelect });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Uživatel nenalezen');
      }
      throw error;
    }
  }
}
