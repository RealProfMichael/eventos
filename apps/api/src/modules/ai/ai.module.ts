import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { AI_RUNTIME, createAiRuntime } from './ai.config';
import { AiConversations } from './ai-conversations';
import { CatalogModule } from '../catalog/catalog.module';
import { LocalPlanning } from './local-planning';
import { EventsModule } from '../events/events.module';
import { AiDraftActions } from './ai-draft-actions';

@Module({
  imports: [EventsModule, CatalogModule],
  controllers: [AiController],
  providers: [
    AiService,
    LocalPlanning,
    AiConversations,
    AiDraftActions,
    { provide: AI_RUNTIME, useFactory: createAiRuntime },
  ],
})
export class AiModule {}
