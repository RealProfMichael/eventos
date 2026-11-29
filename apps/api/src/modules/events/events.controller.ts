import { Body, Controller, Get, Headers, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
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
import { ZodValidationPipe } from '../../common/zod';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationEmailWorker } from '../notifications/notification-email.worker';
import { EventsService } from './events.service';

@ApiTags('events')
@ApiBearerAuth()
@Controller()
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly notifications: NotificationsService,
    private readonly email: NotificationEmailWorker,
  ) {}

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
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    schema: { type: 'string', pattern: '^[A-Za-z0-9_.-]{1,128}$' },
  })
  async notify(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(NotifyAttendeesSchema.omit({ eventId: true }))) body: { message: string },
    @CurrentUser() actor: AuthUser,
    @Headers('idempotency-key') key?: string,
  ) {
    const result = await this.notifications.notify(id, body.message, actor, key);
    void this.email.drain();
    return result;
  }

  @Get('me/dashboard')
  dashboard(@CurrentUser() user: AuthUser) {
    return this.events.dashboard(user);
  }
}
