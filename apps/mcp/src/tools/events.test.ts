import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventosApiClient } from '../api-client.js';
import { createServer } from '../server.js';

const event = {
  id: 'evt 1',
  title: 'Workshop',
  description: null,
  organizerId: 'user-1',
  status: 'PUBLISHED',
  visibility: 'PUBLIC',
  expectedAttendees: 20,
  capacityLimit: null,
  registrationOpen: true,
  createdAt: '2026-11-01T10:00:00.000Z',
  updatedAt: '2026-11-02T10:00:00.000Z',
};

const reservation = {
  id: 'res-1',
  eventId: 'evt 1',
  roomId: 'room-1',
  startsAt: '2026-11-18T12:00:00.000Z',
  endsAt: '2026-11-18T13:00:00.000Z',
  status: 'CONFIRMED',
  requestedById: 'user-1',
  decidedById: null,
  decidedAt: null,
  note: null,
};

describe('event read tools', () => {
  const clients: Client[] = [];

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  async function connected(get: EventosApiClient['get']) {
    const api = new EventosApiClient({ baseUrl: 'http://api.test/api', token: 'user-token' });
    vi.spyOn(api, 'get').mockImplementation(get);
    const mcp = createServer(api);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await mcp.connect(serverTransport);
    const client = new Client({ name: 'event-tools-test', version: '0.0.0' });
    clients.push(client);
    await client.connect(clientTransport);
    return { api, client };
  }

  function text(result: { content: unknown; isError?: boolean }) {
    const block = result.content[0] as { text: string };
    return { error: result.isError === true, body: JSON.parse(block.text) as unknown, raw: block.text };
  }

  it('lists only the caller-visible events and keeps the query', async () => {
    const { api, client } = await connected(async () => ({
      items: [event],
      total: 1,
      page: 2,
      pageSize: 10,
    }));
    const result = text(
      await client.callTool({
        name: 'list_events',
        arguments: { q: 'work', mine: true, page: 2, pageSize: 10 },
      }),
    );
    expect(result.error).toBe(false);
    expect(result.body).toMatchObject({ total: 1, items: [{ id: 'evt 1' }] });
    expect(api.get).toHaveBeenCalledWith('/events', {
      q: 'work',
      mine: true,
      page: 2,
      pageSize: 10,
    });
  });

  it('loads one event and encodes the id', async () => {
    const { api, client } = await connected(async () => ({
      ...event,
      reservations: [reservation],
      registeredCount: 1,
      waitlistedCount: 0,
      myRegistration: null,
    }));
    const result = text(await client.callTool({ name: 'get_event', arguments: { eventId: 'evt 1' } }));
    expect(result.error).toBe(false);
    expect(result.body).toMatchObject({ id: 'evt 1', registeredCount: 1 });
    expect(api.get).toHaveBeenCalledWith('/events/evt%201');
  });

  it('separates reservations of the caller events from reservations the caller requested', async () => {
    const organized = { ...reservation, id: 'res-organized', note: 'poznámka účastníka' };
    const requested = {
      ...reservation,
      id: 'res-requested',
      eventId: 'evt-foreign',
      note: 'žádost na cizí akci',
    };
    const { api, client } = await connected(async (_path, query) => {
      const scope = query as { requestedByMe?: boolean } | undefined;
      return scope?.requestedByMe ? [requested] : [organized];
    });
    const result = text(
      await client.callTool({ name: 'list_my_reservations', arguments: { status: 'CONFIRMED' } }),
    );
    expect(result.error).toBe(false);
    expect(result.body).toEqual({ organized: [organized], requested: [requested] });
    expect(api.get).toHaveBeenCalledWith('/reservations', { mine: true, status: 'CONFIRMED' });
    expect(api.get).toHaveBeenCalledWith('/reservations', { requestedByMe: true, status: 'CONFIRMED' });
  });

  it('returns the API error without inventing an event', async () => {
    const { client } = await connected(async () => {
      throw new Error('API GET /events/missing → 404: Akce nenalezena.');
    });
    const result = await client.callTool({ name: 'get_event', arguments: { eventId: 'missing' } });
    expect(result.isError).toBe(true);
    expect((result.content[0] as { text: string }).text).toContain('404');
    expect((result.content[0] as { text: string }).text).toContain('Akce nenalezena.');
  });
});
