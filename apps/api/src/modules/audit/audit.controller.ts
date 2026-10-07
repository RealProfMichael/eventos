import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuditQuerySchema, type AuditQuery } from '@eventos/shared';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  @Get()
  list(@Query(new ZodValidationPipe(AuditQuerySchema)) _q: AuditQuery) {
    return notImplemented('WP-B-24');
  }
}
