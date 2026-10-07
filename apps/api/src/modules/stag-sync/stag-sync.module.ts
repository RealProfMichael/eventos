import { Module } from '@nestjs/common';
import { StagSyncService } from './stag-sync.service';
import { StagSyncController } from './stag-sync.controller';

@Module({
  controllers: [StagSyncController],
  providers: [StagSyncService],
  exports: [StagSyncService],
})
export class StagSyncModule {}
