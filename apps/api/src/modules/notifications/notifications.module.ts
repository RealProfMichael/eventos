import { Module } from '@nestjs/common';
import { NotificationsListener } from './notifications.listener';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { NotificationEmailWorker } from './notification-email.worker';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsListener, NotificationsService, NotificationEmailWorker],
  exports: [NotificationsService, NotificationEmailWorker],
})
export class NotificationsModule {}
