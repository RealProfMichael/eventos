import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AvailabilitySearchSchema,
  ConflictCheckSchema,
  type AvailabilitySearch,
  type ConflictCheck,
} from '@eventos/shared';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

@ApiTags('availability')
@ApiBearerAuth()
@Controller('availability')
export class AvailabilityController {
  @Post('search')
  search(@Body(new ZodValidationPipe(AvailabilitySearchSchema)) _body: AvailabilitySearch) {
    return notImplemented('WP-B-10');
  }

  @Post('check')
  check(@Body(new ZodValidationPipe(ConflictCheckSchema)) _body: ConflictCheck) {
    return notImplemented('WP-B-11');
  }
}
