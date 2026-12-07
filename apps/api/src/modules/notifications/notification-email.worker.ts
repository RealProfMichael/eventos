import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class NotificationEmailWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationEmailWorker.name);
  private readonly transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? 'localhost',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: false,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  });
  private running?: Promise<void>;
  private stopping = false;
  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    void this.drain();
  }
  async onModuleDestroy() {
    this.stopping = true;
    await this.running;
    this.transport.close();
  }

  @Interval(30_000)
  drain(): Promise<void> {
    if (this.stopping || process.env.NOTIFICATIONS_EMAIL_ENABLED !== 'true') return Promise.resolve();
    if (this.running) return this.running;
    this.running = this.deliver()
      .catch(() => {
        this.logger.warn('Doručování notifikací bude opakováno.');
      })
      .finally(() => {
        this.running = undefined;
      });
    return this.running;
  }

  private async deliver() {
    const now = new Date();
    const pending = await this.prisma.notification.findMany({
      where: {
        emailSentAt: null,
        nextEmailAttemptAt: { lte: now },
        OR: [{ emailClaimUntil: null }, { emailClaimUntil: { lt: now } }],
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { message: true },
      take: 50,
    });
    for (const row of pending) {
      if (this.stopping) break;
      const token = randomUUID();
      const claimed = await this.prisma.notification.updateMany({
        where: {
          id: row.id,
          emailSentAt: null,
          nextEmailAttemptAt: { lte: new Date() },
          OR: [{ emailClaimUntil: null }, { emailClaimUntil: { lt: new Date() } }],
        },
        data: {
          emailClaimToken: token,
          emailClaimUntil: new Date(Date.now() + 60_000),
          emailAttempts: { increment: 1 },
        },
      });
      if (!claimed.count) continue;
      const where = { id: row.id, emailClaimToken: token };
      try {
        const { title, body, link } = row.message;
        const recipient = await this.prisma.user.findUniqueOrThrow({
          where: { id: row.userId },
          select: { email: true },
        });
        await this.transport.sendMail({
          from: process.env.MAIL_FROM ?? 'EventOS <noreply@eventos.local>',
          to: recipient.email,
          subject: title,
          text: `${body}${link ? `\n\n${link}` : ''}`,
          messageId: `<notification-${row.id}@eventos.local>`,
        });
        await this.prisma.notification.updateMany({
          where,
          data: {
            emailSentAt: new Date(),
            emailClaimToken: null,
            emailClaimUntil: null,
            lastEmailError: null,
          },
        });
      } catch {
        await this.prisma.notification.updateMany({
          where,
          data: {
            emailClaimToken: null,
            emailClaimUntil: null,
            lastEmailError: 'SMTP delivery failed',
            nextEmailAttemptAt: new Date(
              Date.now() + Math.min(3_600_000, 30_000 * 2 ** Math.min(row.emailAttempts, 7)),
            ),
          },
        });
      }
    }
  }
}
