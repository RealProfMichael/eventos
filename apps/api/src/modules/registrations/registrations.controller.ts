import { Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { notImplemented } from '../../common/zod';

@ApiTags('registrations')
@ApiBearerAuth()
@Controller('events/:eventId/registrations')
export class RegistrationsController {
  @Get()
  list(@Param('eventId') _eventId: string) {
    return notImplemented('WP-B-14');
  }

  @Post()
  register(@Param('eventId') _eventId: string) {
    return notImplemented('WP-B-14');
  }

  @Delete('me')
  unregister(@Param('eventId') _eventId: string) {
    return notImplemented('WP-B-14');
  }
}
