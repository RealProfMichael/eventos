import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StagClient } from './stag.client';
import { createStagClient } from './stag.config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StagCatalogImporter } from './stag.catalog';
import { StagScheduleImporter } from './stag.schedule-import';
import { StagSyncService } from './stag-sync.service';
import { StagSyncController } from './stag-sync.controller';
import { StagSyncRuns } from './stag.sync-runs';
import { StagSyncScheduler } from './stag.sync-scheduler';

@Module({
  imports: [ConfigModule],
  controllers: [StagSyncController],
  providers: [
    StagSyncService,
    StagSyncRuns,
    StagSyncScheduler,
    {
      provide: StagScheduleImporter,
      inject: [PrismaService, StagClient],
      useFactory: (prisma: PrismaService, client: StagClient) => new StagScheduleImporter(prisma, client),
    },
    { provide: StagClient, inject: [ConfigService], useFactory: createStagClient },
    {
      provide: StagCatalogImporter,
      inject: [PrismaService, StagClient],
      useFactory: (prisma: PrismaService, client: StagClient) => new StagCatalogImporter(prisma, client),
    },
  ],
  exports: [StagSyncService, StagClient, StagSyncRuns],
})
export class StagSyncModule {}
