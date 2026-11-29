import { Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../../common/auth/decorators';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}
  @Get()
  list(@CurrentUser() actor: AuthUser) {
    return this.notifications.list(actor);
  }

  @Post(':id/read')
  markRead(@Param('id') id: string, @CurrentUser() actor: AuthUser) {
    return this.notifications.markRead(id, actor);
  }

  @Post('read-all')
  markAllRead(@CurrentUser() actor: AuthUser) {
    return this.notifications.markAllRead(actor);
  }
}
