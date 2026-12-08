import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { AI_RUNTIME, createAiRuntime } from './ai.config';
import { AiConversations } from './ai-conversations';
import { CatalogModule } from '../catalog/catalog.module';
import { AiPlanningTools } from './ai-planning-tools';
import { ReservationsModule } from '../reservations/reservations.module';
import { AvailabilityModule } from '../availability/availability.module';
import { EventsModule } from '../events/events.module';
import { AiDraftActions } from './ai-draft-actions';
import { AiActionStore } from './ai-action-store';

@Module({
  imports: [EventsModule, CatalogModule, AvailabilityModule, ReservationsModule],
  controllers: [AiController],
  providers: [
    AiService,
    AiPlanningTools,
    AiConversations,
    AiDraftActions,
    AiActionStore,
    { provide: AI_RUNTIME, useFactory: createAiRuntime },
  ],
})
export class AiModule {}
