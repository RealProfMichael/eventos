import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  CalendarQuerySchema,
  CreateEventSchema,
  EVENT_IMAGE_MAX_BYTES,
  EventImagePositionSchema,
  DEFAULT_IMAGE_POSITION,
  type EventImagePosition,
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
import { identifyEventImage } from './event-image';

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

  @Get('events/:id/image')
  @Header('Cache-Control', 'private, no-store')
  image(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.events.getImage(id, user);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('events/:id/image')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: {
        image: { type: 'string', format: 'binary' },
        x: { type: 'integer', minimum: 0, maximum: 100 },
        y: { type: 'integer', minimum: 0, maximum: 100 },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: EVENT_IMAGE_MAX_BYTES + 1, fields: 2, fieldSize: 12, files: 1 },
    }),
  )
  uploadImage(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() fields: { x?: string; y?: string },
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    const contentType = identifyEventImage(file?.buffer);
    const position = new ZodValidationPipe(EventImagePositionSchema).transform({
      x: fields?.x === undefined ? DEFAULT_IMAGE_POSITION.x : Number(fields.x),
      y: fields?.y === undefined ? DEFAULT_IMAGE_POSITION.y : Number(fields.y),
    });
    return this.events.setImage(id, user, { contentType, content: file!.buffer, position });
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Patch('events/:id/image')
  positionImage(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(EventImagePositionSchema)) position: EventImagePosition,
  ) {
    return this.events.positionImage(id, user, position);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Delete('events/:id/image')
  removeImage(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.events.setImage(id, user);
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
