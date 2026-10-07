import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthUser, IS_PUBLIC_KEY } from './decorators';

/** Globální guard: každý endpoint vyžaduje platný Bearer JWT, pokud není označen @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Chybí přihlašovací token');

    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; email: string; name: string; role: AuthUser['role'] }>(
        token,
      );
      req.user = { id: payload.sub, email: payload.email, name: payload.name, role: payload.role } satisfies AuthUser;
      return true;
    } catch {
      throw new UnauthorizedException('Neplatný nebo expirovaný token');
    }
  }
}
