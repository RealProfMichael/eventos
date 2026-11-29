import { useEffect, useRef, useState } from 'react';
import { AiChatRequestSchema, type AiAction, type AiStreamEvent } from '@eventos/shared';
import { ApiError, tokenStorage } from '@/lib/api';
import { streamAiChat, type ChatTransport } from './chat-stream';

export interface ChatToolResult {
  name: string;
  result: unknown;
}
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  tools: ChatToolResult[];
  outcome?: 'streaming' | 'complete' | 'error' | 'cancelled';
  error?: string;
  action?: AiAction;
}

/** One mounted user session. No token, transcript or conversation ID is persisted. */
export function useAiChat(transport: ChatTransport = streamAiChat) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const conversation = useRef<string | undefined>(undefined);
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      active.current?.abort();
      active.current = null;
    };
  }, []);

  async function send(message: string) {
    if (active.current) return;
    const parsed = AiChatRequestSchema.safeParse({ message, conversationId: conversation.current });
    if (!parsed.success) {
      setError('Napište zprávu o délce 1 až 4000 znaků.');
      return;
    }
    const controller = new AbortController();
    const token = tokenStorage.get();
    active.current = controller;
    const id = crypto.randomUUID();
    setError(undefined);
    setBusy(true);
    setMessages((previous) => [
      ...previous.slice(-22),
      { id: crypto.randomUUID(), role: 'user', text: parsed.data.message, tools: [] },
      { id, role: 'assistant', text: '', tools: [], outcome: 'streaming' },
    ]);
    let failed = false;
    const current = () => mounted.current && active.current === controller;
    const update = (change: (message: ChatMessage) => ChatMessage) => {
      if (current())
        setMessages((previous) => previous.map((message) => (message.id === id ? change(message) : message)));
    };
    const onEvent = (event: AiStreamEvent) => {
      if (!current() || controller.signal.aborted) return;
      if (tokenStorage.get() !== token) {
        controller.abort();
        return;
      }
      switch (event.type) {
        case 'text':
          update((message) => ({ ...message, text: message.text + event.delta }));
          break;
        case 'tool':
          update((message) => ({
            ...message,
            tools: [...message.tools, { name: event.name, result: event.result }],
          }));
          break;
        case 'error':
          failed = true;
          update((message) => ({ ...message, error: event.message }));
          break;
        case 'action':
          update((message) => ({ ...message, action: event.action }));
          break;
        case 'done':
          conversation.current = event.conversationId;
          break;
      }
    };
    try {
      await transport(parsed.data, { token, signal: controller.signal, onEvent });
      controller.signal.throwIfAborted();
      update((message) => ({ ...message, outcome: failed ? 'error' : 'complete' }));
    } catch (cause) {
      update((message) => ({
        ...message,
        outcome: controller.signal.aborted ? 'cancelled' : 'error',
        error: controller.signal.aborted
          ? undefined
          : cause instanceof ApiError
            ? cause.message
            : 'Odpověď se nepodařilo dokončit. Zkontrolujte připojení a zkuste to znovu.',
      }));
    } finally {
      if (current()) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  function reset() {
    active.current?.abort();
    active.current = null;
    conversation.current = undefined;
    setMessages([]);
    setError(undefined);
    setBusy(false);
  }
  return { messages, busy, error, send, stop: () => active.current?.abort(), reset };
}
