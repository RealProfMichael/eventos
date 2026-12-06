import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CalendarQuerySchema,
  CreateEventSchema,
  EventQuerySchema,
  NotifyAttendeesSchema,
  UpdateEventSchema,
  type CalendarQuery,
  type CreateEvent,
  type EventQuery,
  type UpdateEvent,
} from '@eventos/shared';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth/decorators';
import { notImplemented, ZodValidationPipe } from '../../common/zod';
import { EventsService } from './events.service';

@ApiTags('events')
@ApiBearerAuth()
@Controller()
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get('events')
  list(@Query(new ZodValidationPipe(EventQuerySchema)) query: EventQuery, @CurrentUser() user: AuthUser) {
    return this.events.list(query, user);
  }

  @Get('events/:id')
  get(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.events.get(id, user);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('events')
  create(@Body(new ZodValidationPipe(CreateEventSchema)) body: CreateEvent, @CurrentUser() user: AuthUser) {
    return this.events.create(body, user);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Patch('events/:id')
  update(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateEventSchema)) body: UpdateEvent,
    @CurrentUser() user: AuthUser,
  ) {
    return this.events.update(id, body, user);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('events/:id/publish')
  publish(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.events.publish(id, user);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('events/:id/cancel')
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.events.cancel(id, user);
  }

  @Get('calendar')
  calendar(
    @Query(new ZodValidationPipe(CalendarQuerySchema)) query: CalendarQuery,
    @CurrentUser() user: AuthUser,
  ) {
    return this.events.calendar(query, user);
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
  dashboard(@CurrentUser() user: AuthUser) {
    return this.events.dashboard(user);
  }
}
