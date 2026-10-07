import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ReservationQuerySchema } from '@eventos/shared';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ChangeReservationSchema,
  CreateReservationSchema,
  CreateRoomBlockSchema,
  DecideReservationSchema,
  type ChangeReservation,
  type CreateReservation,
  type CreateRoomBlock,
} from '@eventos/shared';
import { Roles } from '../../common/auth/decorators';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

@ApiTags('reservations')
@ApiBearerAuth()
@Controller()
export class ReservationsController {
  @Get('reservations')
  list(@Query(new ZodValidationPipe(ReservationQuerySchema)) _query: unknown) {
    return notImplemented('WP-B-13');
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('reservations')
  create(@Body(new ZodValidationPipe(CreateReservationSchema)) _body: CreateReservation) {
    return notImplemented('WP-B-13');
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Patch('reservations/:id')
  change(
    @Param('id') _id: string,
    @Body(new ZodValidationPipe(ChangeReservationSchema)) _b: ChangeReservation,
  ) {
    return notImplemented('WP-B-21');
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('reservations/:id/cancel')
  cancel(@Param('id') _id: string) {
    return notImplemented('WP-B-13');
  }

  @Get('reservations/:id/alternatives')
  alternatives(@Param('id') _id: string) {
    return notImplemented('WP-B-21');
  }

  @Roles('SPACE_MANAGER')
  @Post('reservations/:id/approve')
  approve(@Param('id') _id: string, @Body(new ZodValidationPipe(DecideReservationSchema)) _body: unknown) {
    return notImplemented('WP-B-20');
  }

  @Roles('SPACE_MANAGER')
  @Post('reservations/:id/reject')
  reject(@Param('id') _id: string, @Body(new ZodValidationPipe(DecideReservationSchema)) _body: unknown) {
    return notImplemented('WP-B-20');
  }

  @Get('room-blocks')
  listBlocks() {
    return notImplemented('WP-B-22');
  }

  @Roles('SPACE_MANAGER')
  @Post('room-blocks')
  createBlock(@Body(new ZodValidationPipe(CreateRoomBlockSchema)) _body: CreateRoomBlock) {
    return notImplemented('WP-B-22');
  }

  @Roles('SPACE_MANAGER')
  @Delete('room-blocks/:id')
  deleteBlock(@Param('id') _id: string) {
    return notImplemented('WP-B-22');
  }
}
