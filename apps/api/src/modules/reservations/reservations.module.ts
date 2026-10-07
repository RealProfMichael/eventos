import { Body, Controller, Delete, Get, Injectable, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ChangeReservationSchema,
  CreateReservationSchema,
  CreateRoomBlockSchema,
  type ChangeReservation,
  type CreateReservation,
  type CreateRoomBlock,
} from '@eventos/shared';
import { Roles } from '../../common/auth/decorators';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

/**
 * Rezervace místností a blokace (výpadky).
 * Pravidlo: rezervace bez konfliktu se potvrdí automaticky, místnost s requiresApproval jde do PENDING
 * a schvaluje ji SPACE_MANAGER.
 *
 * TODO(WP-B-13): create/cancel s kontrolou konfliktů (AvailabilityService), emit ReservationCreated/Cancelled
 * TODO(WP-B-20): approve/reject, emit ReservationApproved/Rejected
 * TODO(WP-B-21): změna (PATCH) + alternatives, emit ReservationChanged
 * TODO(WP-B-22): room blocks, detekce zasažených rezervací, emit RoomBlocked
 */
@Injectable()
export class ReservationsService {}

@ApiTags('reservations')
@ApiBearerAuth()
@Controller()
class ReservationsController {
  @Get('reservations')
  list() {
    return notImplemented('WP-B-13');
  }

  @Roles('ORGANIZER')
  @Post('reservations')
  create(@Body(new ZodValidationPipe(CreateReservationSchema)) _body: CreateReservation) {
    return notImplemented('WP-B-13');
  }

  @Roles('ORGANIZER')
  @Patch('reservations/:id')
  change(@Param('id') _id: string, @Body(new ZodValidationPipe(ChangeReservationSchema)) _b: ChangeReservation) {
    return notImplemented('WP-B-21');
  }

  @Roles('ORGANIZER')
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
  approve(@Param('id') _id: string) {
    return notImplemented('WP-B-20');
  }

  @Roles('SPACE_MANAGER')
  @Post('reservations/:id/reject')
  reject(@Param('id') _id: string) {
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

@Module({
  controllers: [ReservationsController],
  providers: [ReservationsService],
  exports: [ReservationsService],
})
export class ReservationsModule {}
