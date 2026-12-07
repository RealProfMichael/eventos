import { describe, expect, it } from 'vitest';
import { AiConversations } from './ai-conversations';
import { createAiRuntime } from './ai.config';

describe('AI conversation isolation', () => {
  it('rejects foreign and missing IDs without exposing history', () => {
    const store = new AiConversations();
    const a = store.acquire('A', undefined, 4);
    a.release({ message: 'private', answer: 'private answer' });
    expect(() => store.acquire('B', a.conversationId, 4)).toThrow('Konverzace není dostupná');
    expect(() => store.acquire('B', 'missing', 4)).toThrow('Konverzace není dostupná');
    expect(store.acquire('A', a.conversationId, 4).history).toEqual([
      { role: 'user', text: 'private' },
      { role: 'model', text: 'private answer' },
    ]);
  });

  it('rejects concurrent turns and releases capacity after failure', () => {
    const store = new AiConversations();
    const a = store.acquire('A', undefined, 1);
    expect(() => store.acquire('A', a.conversationId, 1)).toThrow('Předchozí');
    expect(() => store.acquire('B', undefined, 1)).toThrow('vytížený');
    a.release();
    a.release();
    expect(store.acquire('B', undefined, 1).history).toEqual([]);
  });

  it('expires idle conversations and bounds complete history pairs', () => {
    const store = new AiConversations();
    const a = store.acquire('A', undefined, 4);
    a.release();
    expect(() => store.acquire('A', a.conversationId, 4, Date.now() + 600_001)).toThrow(
      'Konverzace není dostupná',
    );
    let id: string | undefined;
    for (let n = 0; n < 20; n++) {
      const turn = store.acquire('A', id, 4);
      id = turn.conversationId;
      turn.release({ message: `q${n}`, answer: `a${n}` });
    }
    const history = store.acquire('A', id, 4).history;
    expect(history).toHaveLength(24);
    expect(history[0]).toEqual({ role: 'user', text: 'q8' });
    expect(history[23]).toEqual({ role: 'model', text: 'a19' });
  });

  it('starts safely without an AI key and validates MCP addresses and limits', () => {
    expect(createAiRuntime({}).configured).toBe(false);
    expect(() => createAiRuntime({ MCP_URL: 'https://user:secret@example.test/mcp' })).toThrow(
      'Neplatná adresa MCP',
    );
    expect(() => createAiRuntime({ AI_MAX_STEPS: '0' })).toThrow('Neplatná konfigurace');
    expect(() => createAiRuntime({ AI_PROVIDER: 'unknown' })).toThrow('Neplatná konfigurace');
  });

  it('replaces the oldest idle conversation of the same owner without refusing a new chat', () => {
    const store = new AiConversations();
    const first = store.acquire('A', undefined, 4);
    first.release();
    for (let n = 0; n < 10; n++) store.acquire('A', undefined, 4).release();
    expect(() => store.acquire('A', first.conversationId, 4)).toThrow('Konverzace není dostupná');
    expect(store.acquire('B', undefined, 4).history).toEqual([]);
  });
});
