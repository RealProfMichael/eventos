import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AuthUser, IS_PUBLIC_KEY } from './decorators';
import { PrismaService } from '../prisma/prisma.service';

/** Globální guard: každý endpoint vyžaduje platný Bearer JWT, pokud není označen @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Chybí přihlašovací token');

    let payload: { sub: string; ver?: number };
    try {
      payload = await this.jwt.verifyAsync<{ sub: string; ver?: number }>(token);
    } catch {
      throw new UnauthorizedException('Neplatný nebo expirovaný token');
    }
    if (!payload.sub) throw new UnauthorizedException();
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        disabledAt: true,
        sessionVersion: true,
        eventGroups: { select: { groupId: true } },
      },
    });
    if (!user || user.disabledAt || user.sessionVersion !== (payload.ver ?? 0))
      throw new UnauthorizedException('Přihlášení už není platné.');
    const { id, email, name, role, eventGroups } = user;
    req.user = {
      id,
      email,
      name,
      role,
      groupIds: eventGroups.map(({ groupId }) => groupId),
    } satisfies AuthUser;
    return true;
  }
}
