import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@eventos/shared';

/** Data o přihlášeném uživateli, která guard uloží do request.user. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  groupIds?: string[];
}

export const IS_PUBLIC_KEY = 'isPublic';
/** Endpoint nevyžaduje přihlášení. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
/** Endpoint je jen pro uvedené role (ADMIN má přístup vždy). */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Vloží přihlášeného uživatele do parametru handleru: `@CurrentUser() user: AuthUser`. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});
