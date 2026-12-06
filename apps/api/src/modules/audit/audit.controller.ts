import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiNotFoundResponse, ApiTags } from '@nestjs/swagger';
import { AuditQuerySchema, type AuditQuery } from '@eventos/shared';
import { ZodValidationPipe } from '../../common/zod';
import { CurrentUser, type AuthUser } from '../../common/auth/decorators';
import { AuditService } from './audit.service';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @ApiNotFoundResponse({ description: 'Požadovaná akce neexistuje nebo její historie není dostupná.' })
  list(@Query(new ZodValidationPipe(AuditQuerySchema)) query: AuditQuery, @CurrentUser() actor: AuthUser) {
    return this.audit.list(query, actor);
  }
}
