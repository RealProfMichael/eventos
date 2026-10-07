import { Controller, Delete, Get, Injectable, Module, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { notImplemented } from '../../common/zod';

/**
 * Přihlášky na akce.
 * TODO(WP-B-14): přihlásit/odhlásit, kontrola capacityLimit, čekací listina (WAITLISTED),
 * automatický posun z čekací listiny, emit RegistrationCreated/Cancelled
 */
@Injectable()
export class RegistrationsService {}

@ApiTags('registrations')
@ApiBearerAuth()
@Controller('events/:eventId/registrations')
class RegistrationsController {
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

@Module({
  controllers: [RegistrationsController],
  providers: [RegistrationsService],
  exports: [RegistrationsService],
})
export class RegistrationsModule {}
