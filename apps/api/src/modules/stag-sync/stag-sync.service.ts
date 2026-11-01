import { Injectable } from '@nestjs/common';
import { StagCatalogImporter } from './stag.catalog';

/**
 * Synchronizace dat z UHK STAG API (https://stagws.uhk.cz/ws/services/rest2).
 * Ověřené endpointy (bez přihlášení, přidej &outputFormat=JSON):
 *   - /ciselniky/getCiselnik?domena=BUDOVA                 -> seznam budov
 *   - /mistnost/getMistnostiInfo?zkrBudovy=J               -> místnosti budovy (kapacita, typ, poznámka)
 *   - /rozvrhy/getRozvrhByMistnost?budova=J&mistnost=J8&semestr=ZS -> rozvrh místnosti
 * Vzorové odpovědi jsou ve fixtures/stag – vyvíjej a testuj proti nim.
 *
 * StagClient řeší ověřené čtení HTTP; importy níže jej získají přes Nest DI.
 * Katalog importuje syncCatalog; HTTP vrstva a import jsou oddělené od budoucího plánování běhů.
 * TODO(WP-I-03): import rozvrhů + materializace ScheduleOccurrence
 * TODO(WP-I-04): @Cron(STAG_SYNC_CRON), SyncRun log, emit DomainEvents.StagSyncFinished
 */
@Injectable()
export class StagSyncService {
  constructor(private readonly catalog: StagCatalogImporter) {}

  syncCatalog(buildingCodes: string[]) {
    return this.catalog.sync(buildingCodes);
  }
}
