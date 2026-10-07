import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OccupancyQuerySchema, RoomQuerySchema, type OccupancyQuery, type RoomQuery } from '@eventos/shared';
import { ZodValidationPipe } from '../../common/zod';
import { CatalogService } from './catalog.service';

@ApiTags('catalog')
@ApiBearerAuth()
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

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
