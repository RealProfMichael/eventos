import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { AI_RUNTIME, createAiRuntime } from './ai.config';
import { AiConversations } from './ai-conversations';

@Module({
  controllers: [AiController],
  providers: [AiService, AiConversations, { provide: AI_RUNTIME, useFactory: createAiRuntime }],
})
export class AiModule {}
