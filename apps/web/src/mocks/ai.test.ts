import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { setupServer } from 'msw/node';
import { AiStreamEventSchema } from '@eventos/shared';
import { aiHandlers } from './ai';

const server = setupServer(...aiHandlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
const base = 'http://localhost:5173/api/ai/chat';
const send = (body: unknown, token = 'organizer') =>
  fetch(base, {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: `Bearer mock.${token}` },
    body: JSON.stringify(body),
  });

describe('AI stream mock contract', () => {
  it('streams typed events and protects conversation ownership', async () => {
    const response = await send({ message: 'Budovy?' });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const events = (await response.text())
      .trim()
      .split('\n\n')
      .map((frame) => AiStreamEventSchema.parse(JSON.parse(frame.slice(6))));
    expect(events.map((event) => event.type)).toEqual(['tool', 'text', 'text', 'done']);
    const done = events.at(-1)!;
    if (done.type !== 'done') throw new Error('Missing done');
    expect((await send({ message: 'Pokračuj', conversationId: done.conversationId })).status).toBe(200);
    expect((await send({ message: 'Cizí', conversationId: done.conversationId }, 'member')).status).toBe(404);
  });

  it('rejects whitespace, invalid IDs and unauthenticated requests before streaming', async () => {
    expect((await send({ message: '   ' })).status).toBe(400);
    expect((await send({ message: 'Dotaz', conversationId: 'bad-id' })).status).toBe(400);
    expect((await send({ message: 'Dotaz' }, 'missing')).status).toBe(401);
  });
});
