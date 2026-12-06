import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { EventEmitter2, EventEmitterModule } from '@nestjs/event-emitter';
import { DomainEvents } from '@eventos/shared';
import { describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../../common/prisma/prisma.service';
import { NotificationEmailWorker } from './notification-email.worker';
import { NotificationsListener } from './notifications.listener';

describe('NotificationsListener', () => {
  it('lets the STAG dispatcher retry when notification persistence fails', async () => {
    const storageError = new Error('Notification write failed');
    const transaction = vi.fn().mockRejectedValue(storageError);
    const drain = vi.fn();

    @Module({
      imports: [EventEmitterModule.forRoot()],
      providers: [
        {
          provide: NotificationsListener,
          inject: [NotificationEmailWorker, PrismaService],
          useFactory: (email: NotificationEmailWorker, prisma: PrismaService) =>
            new NotificationsListener(email, prisma),
        },
        { provide: PrismaService, useValue: { $transaction: transaction } },
        { provide: NotificationEmailWorker, useValue: { drain } },
      ],
    })
    class TestModule {}

    const app = await NestFactory.createApplicationContext(TestModule, { logger: false });
    try {
      const events = app.get(EventEmitter2);
      await expect(events.emitAsync(DomainEvents.StagSyncFinished)).rejects.toBe(storageError);
      expect(drain).not.toHaveBeenCalled();

      transaction.mockResolvedValueOnce(undefined);
      await events.emitAsync(DomainEvents.StagSyncFinished);
      expect(drain).toHaveBeenCalledOnce();
    } finally {
      await app.close();
    }
  });
});
