import { Body, Controller, Injectable, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AvailabilitySearchSchema,
  ConflictCheckSchema,
  type AvailabilitySearch,
  type ConflictCheck,
} from '@eventos/shared';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

/**
 * JÁDRO SYSTÉMU – dostupnost místností a konflikty.
 * Pomocné čisté funkce intervalsOverlap / freeGaps jsou v @eventos/shared (otestované).
 *
 * TODO(WP-B-10): search() – kandidáti (kapacita, filtry) → obsazenost → freeGaps → skóre → řazení
 * TODO(WP-B-11): checkConflicts() – STAG výskyty + rezervace (PENDING|CONFIRMED) + blokace + kapacita
 * TODO(WP-B-21): findAlternatives(reservationId)
 *
 * Tuto službu používají moduly reservations a ai/mcp – drž její veřejné API stabilní.
 */
@Injectable()
export class AvailabilityService {}

@ApiTags('availability')
@ApiBearerAuth()
@Controller('availability')
class AvailabilityController {
  @Post('search')
  search(@Body(new ZodValidationPipe(AvailabilitySearchSchema)) _body: AvailabilitySearch) {
    return notImplemented('WP-B-10');
  }

  @Post('check')
  check(@Body(new ZodValidationPipe(ConflictCheckSchema)) _body: ConflictCheck) {
    return notImplemented('WP-B-11');
  }
}

@Module({
  controllers: [AvailabilityController],
  providers: [AvailabilityService],
  exports: [AvailabilityService],
})
export class AvailabilityModule {}
