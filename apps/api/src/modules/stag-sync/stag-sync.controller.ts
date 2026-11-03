import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type AuthUser } from '../../common/auth/decorators';
import { ZodValidationPipe } from '../../common/zod';
import {
  StagSyncRequestSchema,
  StagSyncRunsQuerySchema,
  type StagSyncRequest,
  type StagSyncRunsQuery,
} from '@eventos/shared';
import { StagSyncRuns } from './stag.sync-runs';

@ApiTags('admin / stag')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/stag')
export class StagSyncController {
  constructor(private readonly runs: StagSyncRuns) {}
  @Post('sync')
  @HttpCode(202)
  sync(
    @Body(new ZodValidationPipe(StagSyncRequestSchema)) input: StagSyncRequest,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.runs.startManual(input, actor);
  }

  @Get('runs')
  list(
    @Query(new ZodValidationPipe(StagSyncRunsQuerySchema)) query: StagSyncRunsQuery,
    @CurrentUser() actor: AuthUser,
  ) {
    return this.runs.list(query, actor);
  }
}
