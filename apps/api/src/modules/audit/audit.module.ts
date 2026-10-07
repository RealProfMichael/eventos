import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuditQuerySchema, type AuditQuery } from '@eventos/shared';
import { notImplemented, ZodValidationPipe } from '../../common/zod';

/**
 * Historie změn.
 * TODO(WP-B-24): AuditService.record({actorId, actorType: USER|AI|SYSTEM, entityType, entityId, action, changes})
 *   - posluchači doménových událostí (@OnEvent) zapisují záznamy
 *   - actorType=AI, pokud požadavek přišel přes MCP (hlavička X-Actor-Type: AI)
 */
@Injectable()
export class AuditService {}

@ApiTags('audit')
@ApiBearerAuth()
@Controller('audit')
class AuditController {
  @Get()
  list(@Query(new ZodValidationPipe(AuditQuerySchema)) _q: AuditQuery) {
    return notImplemented('WP-B-24');
  }
}

@Module({
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
