import { Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../../common/auth/decorators';
import { RegistrationsService } from './registrations.service';

@ApiTags('registrations')
@ApiBearerAuth()
@Controller('events/:eventId/registrations')
export class RegistrationsController {
  constructor(private readonly registrations: RegistrationsService) {}

  @Get()
  list(@Param('eventId') eventId: string, @CurrentUser() user: AuthUser) {
    return this.registrations.list(eventId, user);
  }

  @Post()
  register(@Param('eventId') eventId: string, @CurrentUser() user: AuthUser) {
    return this.registrations.register(eventId, user);
  }

  @Delete('me')
  unregister(@Param('eventId') eventId: string, @CurrentUser() user: AuthUser) {
    return this.registrations.unregister(eventId, user);
  }
}
