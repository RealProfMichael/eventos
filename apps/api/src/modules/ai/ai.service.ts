import { Inject, Injectable, ServiceUnavailableException, type OnModuleDestroy } from '@nestjs/common';
import { AssistantError, runReadAssistant, type ReadTools } from '@eventos/ai-core';
import { CreateEventSchema, type AiChatRequest, type AiStreamEvent } from '@eventos/shared';
import type { AuthUser } from '../../common/auth/decorators';
import { canOrganize } from '../../common/auth/policies';
import { AiDraftActions } from './ai-draft-actions';
import { AI_RUNTIME, type AiRuntime } from './ai.config';
import { AiConversations } from './ai-conversations';
import { connectHttpReadTools } from './mcp-http-tools';
import { LocalPlanning, planLocalQuery } from './local-planning';

type ConversationHandle = ReturnType<AiConversations['acquire']>;

@Injectable()
export class AiService implements OnModuleDestroy {
  private readonly active = new Set<AbortController>();
  constructor(
    @Inject(AI_RUNTIME) private readonly runtime: AiRuntime,
    private readonly conversations: AiConversations,
    private readonly drafts: AiDraftActions,
    private readonly localPlanning: LocalPlanning,
  ) {}

  prepare(userId: string, body: AiChatRequest): ConversationHandle {
    const handle = this.conversations.acquire(userId, body.conversationId, this.runtime.config.maxConcurrent);
    if (!this.runtime.configured && !planLocalQuery(body.message, handle.history, new Date())) {
      handle.release();
      throw new ServiceUnavailableException('Pro tento dotaz je potřeba nastavený klíč Gemini.');
    }
    return handle;
  }

  async chat(
    handle: ConversationHandle,
    user: AuthUser,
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
      const intent = planLocalQuery(body.message, handle.history, new Date());
      if (intent) {
        const answer = await this.localPlanning.answer(intent, user);
        await emit({ type: 'text', delta: answer }, abort);
        handle.release({
          message: body.message,
          // Keep the conversational intent, not potentially private calendar results.
          answer: 'Použil jsem místní kalendář nebo rozvrh EventOS. Aktuální stav znovu ověř v EventOS.',
        });
        return;
      }
      mcp = await connectHttpReadTools(this.runtime.config.mcpUrl, token, abort);
      const allowDraftProposal = this.drafts.enabled && canOrganize(user);
      const readTools = mcp.tools;
      let proposed = false;
      const tools: ReadTools = {
        list: async (signal) => {
          const available = await readTools.list(signal);
          if (!allowDraftProposal) return available;
          return [
            ...available,
            {
              name: 'propose_event_draft',
              description:
                'Připraví návrh konceptu jen na výslovnou žádost uživatele. Akce vznikne až po potvrzení.',
              inputSchema: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  description: { type: 'string' },
                  expectedAttendees: { type: 'integer', minimum: 1 },
                },
                required: ['title', 'expectedAttendees'],
                additionalProperties: false,
              },
            },
          ];
        },
        call: async (call, signal) => {
          if (call.name !== 'propose_event_draft') return readTools.call(call, signal);
          signal.throwIfAborted();
          if (!allowDraftProposal || proposed) throw new AssistantError('TOOL_NOT_ALLOWED');
          const parsed = CreateEventSchema.safeParse({
            title: call.args.title,
            description: call.args.description,
            expectedAttendees: call.args.expectedAttendees,
            visibility: 'PUBLIC',
            registrationOpen: false,
          });
          if (!parsed.success) throw new AssistantError('TOOL_INVALID_ARGUMENTS');
          proposed = true;
          const action = await this.drafts.propose(user, parsed.data);
          await emit({ type: 'action', action }, signal);
          return { status: 'PROPOSED', requiresHumanConfirmation: true };
        },
      };
      const result = await runReadAssistant({
        message: body.message,
        provider: this.runtime.createProvider(),
        tools,
        allowDraftProposal,
        signal: abort,
        limits: this.runtime.config,
        history: handle.history,
        now: new Date(),
        systemSuffix:
          '\nEventOS rozlišuje výuku z STAG, rezervace místností a univerzitní akce. Akce patří do kalendáře EventOS, jejich seznam se nezjišťuje z náhodné učebny. Kód jako J30 znamená budova J a místnost J30. Pro nástroj rozvrhu použij ID z katalogu, nikoli kód místnosti. Když room search nic nenajde, pojmenuj to a nevydávej jinou místnost za požadovanou. Ruční cesta je Najít místnost → Vybrat a pokračovat → založit akci → po potvrzení prostoru zveřejnit.' +
          '\nPro převod upřesněného místního termínu použij resolve_local_time; jeho startsAt/endsAt potom předej do nástroje dostupnosti. Historie rozhovoru není aktuální důkaz volného termínu; dostupnost vždy znovu ověř nástrojem.' +
          (allowDraftProposal
            ? '\nJediná možnost pro koncept je propose_event_draft: na výslovnou žádost a se zadaným názvem a počtem účastníků předlož návrh, který nic nezveřejní, nezarezervuje ani nevytvoří. Sděl, že uživatel musí potvrdit v kartě.'
            : ''),
        onEvent: async (event) => {
          if (event.type !== 'tool' || event.name !== 'propose_event_draft') await emit(event, abort);
        },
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
