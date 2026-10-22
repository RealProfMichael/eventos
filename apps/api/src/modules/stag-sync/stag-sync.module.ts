import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { StagClient } from './stag.client';
import { createStagClient } from './stag.config';
import { StagSyncService } from './stag-sync.service';
import { StagSyncController } from './stag-sync.controller';

@Module({
  imports: [ConfigModule],
  controllers: [StagSyncController],
  providers: [
    StagSyncService,
    { provide: StagClient, inject: [ConfigService], useFactory: createStagClient },
  ],
  exports: [StagSyncService, StagClient],
})
export class StagSyncModule {}
