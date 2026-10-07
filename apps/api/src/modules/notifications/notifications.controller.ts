import { Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { notImplemented } from '../../common/zod';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  @Get()
  list() {
    return notImplemented('WP-B-23');
  }

  @Post(':id/read')
  markRead(@Param('id') _id: string) {
    return notImplemented('WP-B-23');
  }

  @Post('read-all')
  markAllRead() {
    return notImplemented('WP-B-23');
  }
}
