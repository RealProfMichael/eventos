import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  AvailabilitySearchSchema,
  ConflictCheckSchema,
  type AvailabilitySearch,
  type ConflictCheck,
} from '@eventos/shared';
import { ZodValidationPipe } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../../common/auth/decorators';
import { AvailabilityService } from './availability.service';

@ApiTags('availability')
@ApiBearerAuth()
@Controller('availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}
  @Post('search')
  @HttpCode(200)
  search(@Body(new ZodValidationPipe(AvailabilitySearchSchema)) body: AvailabilitySearch) {
    return this.availability.search(body);
  }

  @Post('check')
  @HttpCode(200)
  check(
    @Body(new ZodValidationPipe(ConflictCheckSchema)) body: ConflictCheck,
    @CurrentUser() user: AuthUser,
  ) {
    return this.availability.check(body, user);
  }
}
