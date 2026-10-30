import { Inject, Injectable, ServiceUnavailableException, type OnModuleDestroy } from '@nestjs/common';
import { runReadAssistant } from '@eventos/ai-core';
import type { AiChatRequest, AiStreamEvent } from '@eventos/shared';
import { AI_RUNTIME, type AiRuntime } from './ai.config';
import { AiConversations } from './ai-conversations';
import { connectHttpReadTools } from './mcp-http-tools';

type ConversationHandle = ReturnType<AiConversations['acquire']>;

@Injectable()
export class AiService implements OnModuleDestroy {
  private readonly active = new Set<AbortController>();
  constructor(
    @Inject(AI_RUNTIME) private readonly runtime: AiRuntime,
    private readonly conversations: AiConversations,
  ) {}

  prepare(userId: string, body: AiChatRequest): ConversationHandle {
    if (!this.runtime.configured)
      throw new ServiceUnavailableException(
        'AI není nakonfigurovaná. Doplňte klíč providera v backend .env.',
      );
    return this.conversations.acquire(userId, body.conversationId, this.runtime.config.maxConcurrent);
  }

  async chat(
    handle: ConversationHandle,
    token: string,
    body: AiChatRequest,
    signal: AbortSignal,
    emit: (event: AiStreamEvent, signal: AbortSignal) => Promise<void>,
  ) {
    const controller = new AbortController();
    this.active.add(controller);
    const abort = AbortSignal.any([
      signal,
      controller.signal,
      AbortSignal.timeout(this.runtime.config.timeoutMs),
    ]);
    let mcp: Awaited<ReturnType<typeof connectHttpReadTools>> | undefined;
    try {
      abort.throwIfAborted();
      mcp = await connectHttpReadTools(this.runtime.config.mcpUrl, token, abort);
      const result = await runReadAssistant({
        message: body.message,
        provider: this.runtime.createProvider(),
        tools: mcp.tools,
        signal: abort,
        limits: this.runtime.config,
        history: handle.history,
        now: new Date(),
        systemSuffix:
          '\nPro převod upřesněného místního termínu použij resolve_local_time; jeho startsAt/endsAt potom předej do nástroje dostupnosti. Historie rozhovoru není aktuální důkaz volného termínu; dostupnost vždy znovu ověř nástrojem.',
        onEvent: (event) => emit(event, abort),
      });
      abort.throwIfAborted();
      handle.release({ message: body.message, answer: result.text });
    } finally {
      handle.release();
      await mcp?.close();
      this.active.delete(controller);
    }
  }

  onModuleDestroy() {
    for (const controller of this.active) controller.abort();
  }
}
