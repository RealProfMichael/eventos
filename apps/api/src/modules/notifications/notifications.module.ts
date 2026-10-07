import { Module } from '@nestjs/common';
import { NotificationsListener } from './notifications.listener';
import { NotificationsController } from './notifications.controller';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsListener],
})
export class NotificationsModule {}
