import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ReservationQuerySchema } from '@eventos/shared';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  ChangeReservationSchema,
  CreateReservationSchema,
  CreateRoomBlockSchema,
  DecideReservationSchema,
  RoomBlockQuerySchema,
  type ChangeReservation,
  type CreateReservation,
  type CreateRoomBlock,
  type DecideReservation,
} from '@eventos/shared';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod';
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
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ChangeReservationSchema)) body: ChangeReservation,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reservations.change(id, body, user);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Post('reservations/:id/cancel')
  cancel(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.reservations.cancel(id, user);
  }

  @Roles('ORGANIZER', 'SPACE_MANAGER')
  @Get('reservations/:id/alternatives')
  alternatives(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.reservations.alternatives(id, user);
  }

  @Roles('SPACE_MANAGER')
  @Get('reservations/approval-queue')
  approvalQueue(@CurrentUser() user: AuthUser) {
    return this.reservations.approvalQueue(user);
  }

  @Roles('SPACE_MANAGER')
  @Post('reservations/:id/approve')
  approve(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(DecideReservationSchema)) body: DecideReservation,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reservations.decide(id, 'approved', body, user);
  }

  @Roles('SPACE_MANAGER')
  @Post('reservations/:id/reject')
  reject(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(DecideReservationSchema)) body: DecideReservation,
    @CurrentUser() user: AuthUser,
  ) {
    return this.reservations.decide(id, 'rejected', body, user);
  }

  @Get('room-blocks')
  listBlocks(
    @Query(new ZodValidationPipe(RoomBlockQuerySchema)) query: z.infer<typeof RoomBlockQuerySchema>,
  ) {
    return this.reservations.listBlocks(query.roomId);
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
