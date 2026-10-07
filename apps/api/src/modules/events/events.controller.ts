import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CalendarQuerySchema, EventQuerySchema } from '@eventos/shared';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CreateEventSchema,
  UpdateEventSchema,
  NotifyAttendeesSchema,
  type CreateEvent,
  type UpdateEvent,
} from '@eventos/shared';
import { Roles } from '../../common/auth/decorators';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

@ApiTags('events')
@ApiBearerAuth()
@Controller()
export class EventsController {
  @Get('events')
  list(@Query(new ZodValidationPipe(EventQuerySchema)) _query: unknown) {
    return notImplemented('WP-B-12');
  }

  @Get('events/:id')
  get(@Param('id') _id: string) {
    return notImplemented('WP-B-12');
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('events')
  create(@Body(new ZodValidationPipe(CreateEventSchema)) _body: CreateEvent) {
    return notImplemented('WP-B-12');
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Patch('events/:id')
  update(@Param('id') _id: string, @Body(new ZodValidationPipe(UpdateEventSchema)) _body: UpdateEvent) {
    return notImplemented('WP-B-12');
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('events/:id/publish')
  publish(@Param('id') _id: string) {
    return notImplemented('WP-B-12');
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('events/:id/cancel')
  cancel(@Param('id') _id: string) {
    return notImplemented('WP-B-12');
  }

  @Get('calendar')
  calendar(@Query(new ZodValidationPipe(CalendarQuerySchema)) _query: unknown) {
    return notImplemented('WP-B-15');
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('events/:id/notify')
  notify(
    @Param('id') _id: string,
    @Body(new ZodValidationPipe(NotifyAttendeesSchema.omit({ eventId: true }))) _body: unknown,
  ) {
    return notImplemented('WP-B-23');
  }

  @Get('me/dashboard')
  dashboard() {
    return notImplemented('WP-FE-14');
  }
}
