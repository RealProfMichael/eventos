import { Body, Controller, Get, Injectable, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateEventSchema, UpdateEventSchema, type CreateEvent, type UpdateEvent } from '@eventos/shared';
import { Roles } from '../../common/auth/decorators';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

/**
 * Akce (eventy).
 * TODO(WP-B-12): CRUD, stavy DRAFT → PUBLISHED → CANCELLED/COMPLETED, emit DomainEvents.EventUpdated/EventCancelled
 * TODO(WP-B-15): kalendářový feed GET /calendar
 */
@Injectable()
export class EventsService {}

@ApiTags('events')
@ApiBearerAuth()
@Controller()
class EventsController {
  @Get('events')
  list() {
    return notImplemented('WP-B-12');
  }

  @Get('events/:id')
  get(@Param('id') _id: string) {
    return notImplemented('WP-B-12');
  }

  @Roles('ORGANIZER')
  @Post('events')
  create(@Body(new ZodValidationPipe(CreateEventSchema)) _body: CreateEvent) {
    return notImplemented('WP-B-12');
  }

  @Roles('ORGANIZER')
  @Patch('events/:id')
  update(@Param('id') _id: string, @Body(new ZodValidationPipe(UpdateEventSchema)) _body: UpdateEvent) {
    return notImplemented('WP-B-12');
  }

  @Roles('ORGANIZER')
  @Post('events/:id/publish')
  publish(@Param('id') _id: string) {
    return notImplemented('WP-B-12');
  }

  @Roles('ORGANIZER')
  @Post('events/:id/cancel')
  cancel(@Param('id') _id: string) {
    return notImplemented('WP-B-12');
  }

  @Get('calendar')
  calendar() {
    return notImplemented('WP-B-15');
  }
}

@Module({
  controllers: [EventsController],
  providers: [EventsService],
  exports: [EventsService],
})
export class EventsModule {}
