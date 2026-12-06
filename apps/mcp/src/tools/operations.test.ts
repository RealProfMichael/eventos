import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it, vi } from 'vitest';
import { createServer } from '../server.js';
import { EventosApiClient } from '../api-client.js';

describe('WP-A-23 operational MCP tools', () => {
  it('reads history and alternatives through the user API client', async () => {
    const api = new EventosApiClient({ baseUrl: 'http://localhost:3000/api', token: 'user-token' });
    const get = vi.spyOn(api, 'get');
    get.mockImplementation(async (path) => {
      if (path === '/audit')
        return [
          {
            id: 'a1',
            actorId: 'organizer',
            actorType: 'USER',
            entityType: 'Event',
            entityId: 'e1',
            action: 'published',
            changes: { status: { before: 'DRAFT', after: 'PUBLISHED' } },
            createdAt: '2035-01-01T10:00:00.000Z',
          },
        ];
      if (path.startsWith('/reservations/'))
        return [
          {
            room: {
              id: 'r3',
              buildingId: 'b1',
              buildingCode: 'J',
              code: 'J3',
              type: 'Učebna',
              capacity: 60,
              floor: '1',
              department: 'FIM',
              note: null,
              features: ['projektor'],
              requiresApproval: false,
              isActive: true,
              source: 'STAG',
            },
            startsAt: '2035-10-22T11:00:00.000Z',
            endsAt: '2035-10-22T14:00:00.000Z',
            reasons: ['stejný den'],
          },
        ];
      throw new Error(`unexpected ${path}`);
    });

    const server = createServer(api);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);

    const history = await client.callTool({
      name: 'get_history',
      arguments: { entityType: 'Event', entityId: 'e1' },
    });
    expect(history.isError).toBeFalsy();
    const historyText = history.content.find((part) => part.type === 'text');
    expect(historyText && 'text' in historyText ? JSON.parse(historyText.text) : null).toEqual(
      expect.arrayContaining([expect.objectContaining({ action: 'published' })]),
    );
    expect(get).toHaveBeenCalledWith('/audit', { entityType: 'Event', entityId: 'e1' });

    const alternatives = await client.callTool({
      name: 'find_alternatives',
      arguments: { reservationId: 'res-1' },
    });
    expect(alternatives.isError).toBeFalsy();
    expect(get).toHaveBeenCalledWith('/reservations/res-1/alternatives');

    await client.close();
    await server.close();
  });

  it('proposes change_reservation and notify_attendees without executing writes', async () => {
    const api = new EventosApiClient({ baseUrl: 'http://localhost:3000/api', token: 'user-token' });
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      id: 'action-1',
      status: 'PROPOSED',
      operation: {
        kind: 'CHANGE_RESERVATION',
        reservationId: 'res-1',
        input: { roomId: 'r3' },
      },
      expiresAt: '2035-01-01T10:10:00.000Z',
    });

    const server = createServer(api);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);

    const changed = await client.callTool({
      name: 'change_reservation',
      arguments: { reservationId: 'res-1', roomId: 'r3' },
    });
    expect(changed.isError).toBeFalsy();
    expect(post).toHaveBeenCalledWith('/ai/actions', {
      operation: { kind: 'CHANGE_RESERVATION', reservationId: 'res-1', input: { roomId: 'r3' } },
    });

    post.mockResolvedValueOnce({
      id: 'action-2',
      status: 'PROPOSED',
      operation: {
        kind: 'NOTIFY_ATTENDEES',
        input: { eventId: 'e1', message: 'Přesun do J3' },
      },
      expiresAt: '2035-01-01T10:10:00.000Z',
    });
    const notified = await client.callTool({
      name: 'notify_attendees',
      arguments: { eventId: 'e1', message: 'Přesun do J3' },
    });
    expect(notified.isError).toBeFalsy();
    expect(post).toHaveBeenLastCalledWith('/ai/actions', {
      operation: {
        kind: 'NOTIFY_ATTENDEES',
        input: { eventId: 'e1', message: 'Přesun do J3' },
      },
    });

    await client.close();
    await server.close();
  });
});
