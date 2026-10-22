import { Injectable, Logger } from '@nestjs/common';

/**
 * Synchronizace dat z UHK STAG API (https://stagws.uhk.cz/ws/services/rest2).
 * Ověřené endpointy (bez přihlášení, přidej &outputFormat=JSON):
 *   - /ciselniky/getCiselnik?domena=BUDOVA                 -> seznam budov
 *   - /mistnost/getMistnostiInfo?zkrBudovy=J               -> místnosti budovy (kapacita, typ, poznámka)
 *   - /rozvrhy/getRozvrhByMistnost?budova=J&mistnost=J8&semestr=ZS -> rozvrh místnosti
 * Vzorové odpovědi jsou ve fixtures/stag – vyvíjej a testuj proti nim.
 *
 * StagClient řeší ověřené čtení HTTP; importy níže jej získají přes Nest DI.
 * TODO(WP-I-02): import budov a místností (upsert, použij mapStagRoom ze stag.mapper.ts)
 * TODO(WP-I-03): import rozvrhů + materializace ScheduleOccurrence
 * TODO(WP-I-04): @Cron(STAG_SYNC_CRON), SyncRun log, emit DomainEvents.StagSyncFinished
 */
@Injectable()
export class StagSyncService {
  private readonly logger = new Logger(StagSyncService.name);
}
