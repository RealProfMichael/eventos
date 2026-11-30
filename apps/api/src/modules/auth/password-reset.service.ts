import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import nodemailer from 'nodemailer';
import type { PasswordReset } from '@eventos/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { BCRYPT_ROUNDS } from './auth.service';

const MINUTE = 60_000;
const RESET_LIFETIME = 30 * MINUTE;
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class PasswordResetService implements OnModuleDestroy {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly requests = new Map<string, { count: number; expiresAt: number }>();
  private readonly transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'localhost',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === 'true',
    ...(process.env.SMTP_USER && process.env.SMTP_PASSWORD
      ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }
      : {}),
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  });

  constructor(private readonly prisma: PrismaService) {}

  async request(email: string, ip: string) {
    const origin = URL.parse(process.env.PASSWORD_RESET_ORIGIN ?? '');
    const local = origin && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
    if (
      !origin ||
      origin.username ||
      origin.password ||
      !(origin.protocol === 'https:' || (local && origin.protocol === 'http:'))
    )
      throw new ServiceUnavailableException('Obnova hesla e-mailem není v tomto prostředí dostupná.');
    const link = new URL('/reset-password', origin.origin);
    const now = Date.now();
    if (!this.recordRequest(ip, now)) return;
    const token = randomBytes(32).toString('hex');
    const hash = digest(token);
    const address = email.toLowerCase();
    const created = await this.prisma.user.updateMany({
      where: {
        email: address,
        disabledAt: null,
        OR: [
          { passwordResetExpiresAt: null },
          { passwordResetExpiresAt: { lte: new Date(now + RESET_LIFETIME - MINUTE) } },
        ],
      },
      data: { passwordResetHash: hash, passwordResetExpiresAt: new Date(now + RESET_LIFETIME) },
    });
    if (!created.count) return;
    link.hash = token;
    // SMTP duration must not disclose whether the account exists.
    void this.deliver(address, link, hash);
  }

  async confirm({ token, newPassword }: PasswordReset, ip: string) {
    const invalid = () => new BadRequestException('Odkaz je neplatný nebo vypršel. Vyžádejte si nový odkaz.');
    if (!this.recordRequest(ip, Date.now())) throw invalid();
    const where = {
      passwordResetHash: digest(token),
      disabledAt: null,
      passwordResetExpiresAt: { gt: new Date() },
    };
    if (!(await this.prisma.user.findFirst({ where, select: { id: true } }))) throw invalid();
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    const changed = await this.prisma.user.updateMany({
      where: { ...where, passwordResetExpiresAt: { gt: new Date() } },
      data: {
        passwordHash,
        passwordResetHash: null,
        passwordResetExpiresAt: null,
        sessionVersion: { increment: 1 },
      },
    });
    if (!changed.count) throw invalid();
  }

  onModuleDestroy() {
    this.transport.close();
  }

  private recordRequest(ip: string, now: number) {
    for (const [address, limit] of this.requests) if (limit.expiresAt <= now) this.requests.delete(address);
    const current = this.requests.get(ip);
    if (current) return ++current.count <= 30;
    if (this.requests.size >= 1000) return false;
    this.requests.set(ip, { count: 1, expiresAt: now + 15 * MINUTE });
    return true;
  }

  private async deliver(to: string, link: URL, hash: string) {
    try {
      await this.transport.sendMail({
        from: process.env.MAIL_FROM ?? 'EventOS <noreply@eventos.local>',
        to,
        subject: 'Obnovení hesla k EventOS',
        html: `<p>Nové heslo nastavíte do 30 minut.</p><p><a href="${link.href}">Nastavit nové heslo</a></p><p>Pokud jste o změnu nežádali, zprávu ignorujte.</p>`,
        text: `Nové heslo nastavíte tímto odkazem do 30 minut:
${link.href}
Pokud jste o změnu nežádali, zprávu ignorujte.`,
      });
    } catch {
      this.logger.warn('E-mail pro obnovení hesla se nepodařilo odeslat.');
      await this.prisma.user
        .updateMany({
          where: { passwordResetHash: hash },
          data: { passwordResetHash: null, passwordResetExpiresAt: null },
        })
        .catch(() => this.logger.warn('Záznam neodeslaného odkazu se nepodařilo zrušit.'));
    }
  }
}
