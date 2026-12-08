import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { AiActionSchema } from '@eventos/shared';
import { handlers } from './handlers';
import { mockAiActions } from './ai-actions';
import { mockEvents } from './event-data';
import { resetMockEvents } from './events';
import { mockEventGroups, users } from './data';

const server = setupServer(...handlers);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  resetMockEvents();
  mockAiActions.clear();
});
const send = (path: string, body: unknown, token = 'organizer') =>
  fetch(`http://localhost:5173/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer mock.${token}` },
    body: JSON.stringify(body),
  });

describe('AI proposal fixture', () => {
  const operation = { kind: 'CREATE_EVENT', input: { title: 'AI seminář', expectedAttendees: 20 } };
  it('stores a typed proposal for the caller without creating an event', async () => {
    const before = Date.now();
    const response = await send('/ai/actions', { operation });
    expect(response.status).toBe(201);
    const action = AiActionSchema.parse(await response.json());
    expect(action.status).toBe('PROPOSED');
    expect(new Date(action.expiresAt).getTime()).toBeGreaterThanOrEqual(before + 600_000);
    expect(mockAiActions.get(action.id)?.userId).toBe('organizer');
    expect(mockEvents).toEqual([]);
    expect((await send(`/ai/actions/${action.id}/confirm`, {})).status).toBe(501);
    expect(mockEvents).toEqual([]);
  });
  it('rejects spoofed lifecycle fields, missing auth and member organizational writes', async () => {
    expect((await send('/ai/actions', { operation }, 'missing')).status).toBe(401);
    expect((await send('/ai/actions', { operation }, 'member')).status).toBe(403);
    expect((await send('/ai/actions', { operation, status: 'EXECUTED' })).status).toBe(400);
    expect((await send('/ai/actions', { operation: { kind: 'NOTIFY_ATTENDEES' } })).status).toBe(400);
    expect(mockAiActions.size).toBe(0);
  });
  it('hides foreign drafts and reservations while allowing the owner to propose', async () => {
    const eventResponse = await send('/events', operation.input);
    expect(eventResponse.status).toBe(201);
    const event = await eventResponse.json();
    const request = { operation: { kind: 'REGISTER_FOR_EVENT', eventId: event.id } };
    expect((await send('/ai/actions', request, 'member')).status).toBe(404);
    expect((await send('/ai/actions', request, 'manager')).status).toBe(404);
    const unknown = await send('/ai/actions', {
      operation: { kind: 'CANCEL_RESERVATION', reservationId: 'missing' },
    });
    expect(unknown.status).toBe(404);
    const before = structuredClone(mockEvents);
    const proposed = await send('/ai/actions', request);
    expect(proposed.status).toBe(201);
    const proposal = AiActionSchema.parse(await proposed.json());
    expect((await send(`/ai/actions/${proposal.id}/confirm`, {}, 'member')).status).toBe(404);
    expect((await send(`/ai/actions/${proposal.id}/confirm`, {})).status).toBe(409);
    expect(mockAiActions.get(proposal.id)?.action.status).toBe('PROPOSED');
    expect(mockEvents).toEqual(before);
  });
  it('removes access to group proposals when membership is removed, even for an existing participant', async () => {
    const member = users.find((user) => user.id === 'member')!;
    const previousGroups = member.groupIds;
    const group = { id: 'ai-proposal-group', name: 'AI proposal group' };
    mockEventGroups.push(group);
    try {
      const eventResponse = await send('/events', operation.input);
      expect(eventResponse.status).toBe(201);
      const { id } = await eventResponse.json();
      const event = mockEvents.find((row) => row.id === id)!;
      event.status = 'PUBLISHED';
      event.visibility = 'INTERNAL';
      event.audienceGroupId = group.id;
      event.registrations.push({
        id: 'ai-proposal-registration',
        eventId: id,
        userId: member.id,
        status: 'REGISTERED',
        createdAt: new Date().toISOString(),
      });
      const request = { operation: { kind: 'REGISTER_FOR_EVENT', eventId: id } };
      member.groupIds = [group.id];
      expect((await send('/ai/actions', request, 'member')).status).toBe(201);
      member.groupIds = [];
      expect((await send('/ai/actions', request, 'member')).status).toBe(404);
      expect((await send('/ai/actions', request, 'manager')).status).toBe(404);
    } finally {
      member.groupIds = previousGroups;
      mockEventGroups.splice(mockEventGroups.indexOf(group), 1);
    }
  });
});
