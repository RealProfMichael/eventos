import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@eventos/shared';
import { AuthUser, ROLES_KEY } from './decorators';

/**
 * Globální guard pro role. Jemnější pravidla (vlastník akce smí editovat svou akci apod.)
 * patří do service vrstvy a používají helpery z policies.ts (viz docs/RBAC.md).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!required?.length) return true;

    const user: AuthUser | undefined = ctx.switchToHttp().getRequest().user;
    if (user && (user.role === 'ADMIN' || required.includes(user.role))) return true;
    throw new ForbiddenException('Na tuto akci nemáte oprávnění');
  }
}
