import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AdminRoomQuerySchema,
  AdminRoomUpdateSchema,
  OccupancyQuerySchema,
  RoomQuerySchema,
  type AdminRoomQuery,
  type AdminRoomUpdate,
  type OccupancyQuery,
  type RoomQuery,
} from '@eventos/shared';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod';
import { CatalogService } from './catalog.service';
import { AdminRoomsService } from './admin-rooms.service';

@ApiTags('catalog')
@ApiBearerAuth()
@Controller()
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly adminRooms: AdminRoomsService,
  ) {}

  @Get('admin/rooms')
  @Roles('ADMIN')
  listAdminRooms(@Query(new ZodValidationPipe(AdminRoomQuerySchema)) query: AdminRoomQuery) {
    return this.adminRooms.list(query);
  }

  @Patch('admin/rooms/:id')
  @Roles('ADMIN')
  updateAdminRoom(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AdminRoomUpdateSchema)) body: AdminRoomUpdate,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.adminRooms.update(id, body, actor);
  }

  @Get('buildings')
  listBuildings() {
    return this.catalog.listBuildings();
  }

  @Get('rooms')
  listRooms(@Query(new ZodValidationPipe(RoomQuerySchema)) query: RoomQuery) {
    return this.catalog.listRooms(query);
  }

  @Get('rooms/:id')
  getRoom(@Param('id') id: string) {
    return this.catalog.getRoom(id);
  }

  @Get('rooms/:id/occupancy')
  getOccupancy(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(OccupancyQuerySchema)) query: OccupancyQuery,
  ) {
    return this.catalog.getOccupancy(id, query);
  }
}
