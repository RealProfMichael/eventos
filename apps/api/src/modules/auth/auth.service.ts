import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { timingSafeEqual } from 'node:crypto';
import type {
  BootstrapAdminRequest,
  ChangePassword,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  User,
} from '@eventos/shared';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/prisma/prisma.service';
import { withResourceLocks } from '../../common/prisma/resource-locks';

export const BCRYPT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async bootstrapStatus() {
    if (process.env.ADMIN_BOOTSTRAP_ENABLED !== 'true') return { required: false };
    const admin = await this.prisma.user.findFirst({
      where: { role: 'ADMIN' },
      select: { id: true },
    });
    return { required: !admin };
  }

  async bootstrapAdmin(input: BootstrapAdminRequest): Promise<LoginResponse> {
    if (process.env.ADMIN_BOOTSTRAP_ENABLED !== 'true') {
      throw new ForbiddenException('Inicializace prvního správce není povolena.');
    }
    const expectedToken = process.env.ADMIN_BOOTSTRAP_TOKEN;
    const suppliedToken = Buffer.from(input.bootstrapToken);
    const configuredToken = expectedToken ? Buffer.from(expectedToken) : Buffer.alloc(0);
    if (
      configuredToken.length < 32 ||
      suppliedToken.length !== configuredToken.length ||
      !timingSafeEqual(suppliedToken, configuredToken)
    ) {
      throw new ForbiddenException('Jednorázový klíč inicializace není platný.');
    }
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    try {
      const user = await withResourceLocks(this.prisma, ['admin:roles'], async (tx) => {
        // Share the role-management lock and check any prior admin, including disabled accounts.
        const existingAdmin = await tx.user.findFirst({
          where: { role: 'ADMIN' },
          select: { id: true },
        });
        if (existingAdmin) throw new ConflictException('První správce už byl vytvořen.');
        return tx.user.create({
          data: {
            email: input.email.toLowerCase(),
            name: input.name,
            passwordHash,
            role: 'ADMIN',
          },
        });
      });
      return { accessToken: await this.sign(user), user: this.toDto(user) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Účet s tímto e-mailem už existuje');
      }
      throw error;
    }
  }

  async login({ email, password }: LoginRequest): Promise<LoginResponse> {
    const domain = process.env.LOCAL_LOGIN_DOMAIN;
    const address = !email.includes('@') && domain ? `${email}@${domain}` : email;
    const user = await this.prisma.user.findUnique({ where: { email: address.toLowerCase() } });
    if (!user || user.disabledAt || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Nesprávný e-mail nebo heslo');
    }
    return { accessToken: await this.sign(user), user: this.toDto(user) };
  }

  async register({ email, name, password }: RegisterRequest): Promise<LoginResponse> {
    try {
      const user = await this.prisma.user.create({
        data: {
          email: email.toLowerCase(),
          name,
          passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
          role: 'MEMBER',
        },
      });
      return { accessToken: await this.sign(user), user: this.toDto(user) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Účet s tímto e-mailem už existuje');
      }
      throw error;
    }
  }

  async changePassword(userId: string, { currentPassword, newPassword }: ChangePassword): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw new BadRequestException('Současné heslo není správné');
    }
    // A stored password can already exceed 72 bytes. bcrypt then ignores the suffix, so a different
    // string may still match the hash. Reject that before writing a new hash.
    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      throw new BadRequestException('Nové heslo se musí lišit od současného');
    }
    const changed = await this.prisma.user.updateMany({
      where: {
        id: user.id,
        disabledAt: null,
        passwordHash: user.passwordHash,
        sessionVersion: user.sessionVersion,
      },
      data: {
        passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS),
        passwordResetHash: null,
        passwordResetExpiresAt: null,
        sessionVersion: { increment: 1 },
      },
    });
    if (!changed.count) throw new ConflictException('Účet se mezitím změnil. Zkuste to znovu.');
    return this.toDto(user);
  }

  async me(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    return this.toDto(user);
  }

  private sign(user: {
    id: string;
    email: string;
    name: string;
    role: User['role'];
    sessionVersion: number;
  }) {
    return this.jwt.signAsync({
      sub: user.id,
      ver: user.sessionVersion,
      email: user.email,
      name: user.name,
      role: user.role,
    });
  }

  private toDto(u: { id: string; email: string; name: string; role: User['role'] }): User {
    return { id: u.id, email: u.email, name: u.name, role: u.role };
  }
}
