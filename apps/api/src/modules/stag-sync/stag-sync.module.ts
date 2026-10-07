import { Controller, Get, Injectable, Logger, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth/decorators';
import { notImplemented } from '../../common/zod';

/**
 * Synchronizace dat z UHK STAG API (https://stagws.uhk.cz/ws/services/rest2).
 * Ověřené endpointy (bez přihlášení, přidej &outputFormat=JSON):
 *   - /ciselniky/getCiselnik?domena=BUDOVA                 -> seznam budov
 *   - /mistnost/getMistnostiInfo?zkrBudovy=J               -> místnosti budovy (kapacita, typ, poznámka)
 *   - /rozvrhy/getRozvrhByMistnost?budova=J&mistnost=J8&semestr=ZS -> rozvrh místnosti
 * Vzorové odpovědi jsou ve fixtures/stag – vyvíjej a testuj proti nim.
 *
 * TODO(WP-I-01): StagClient (typované volání, retry, limit souběhu, cache)
 * TODO(WP-I-02): import budov a místností (upsert, použij mapStagRoom ze stag.mapper.ts)
 * TODO(WP-I-03): import rozvrhů + materializace ScheduleOccurrence
 * TODO(WP-I-04): @Cron(STAG_SYNC_CRON), SyncRun log, emit DomainEvents.StagSyncFinished
 */
@Injectable()
export class StagSyncService {
  private readonly logger = new Logger(StagSyncService.name);
}

@ApiTags('admin / stag')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/stag')
class StagSyncController {
  @Post('sync')
  sync() {
    return notImplemented('WP-I-04');
  }

  @Get('runs')
  runs() {
    return notImplemented('WP-I-04');
  }
}

@Module({
  controllers: [StagSyncController],
  providers: [StagSyncService],
  exports: [StagSyncService],
})
export class StagSyncModule {}
