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
import { CurrentUser, Roles, type AuthUser } from '../../common/auth/decorators';
import { notImplemented, ZodValidationPipe } from '../../common/zod';
import type { z } from 'zod';
import { ReservationsService } from './reservations.service';

@ApiTags('reservations')
@ApiBearerAuth()
@Controller()
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  @Get('reservations')
  list(
    @Query(new ZodValidationPipe(ReservationQuerySchema)) query: z.infer<typeof ReservationQuerySchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reservations.list(query, user);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('reservations')
  create(
    @Body(new ZodValidationPipe(CreateReservationSchema)) body: CreateReservation,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reservations.create(body, user);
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
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.reservations.cancel(id, user);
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
    return this.reservations.listBlocks();
  }

  @Roles('SPACE_MANAGER')
  @Post('room-blocks')
  createBlock(
    @Body(new ZodValidationPipe(CreateRoomBlockSchema)) body: CreateRoomBlock,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reservations.createBlock(body, user);
  }

  @Roles('SPACE_MANAGER')
  @Delete('room-blocks/:id')
  deleteBlock(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.reservations.deleteBlock(id, user);
  }
}
