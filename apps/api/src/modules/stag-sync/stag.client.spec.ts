import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer, type Server } from 'node:http';
import { once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { StagClient, StagClientError } from './stag.client';
import { createStagClient } from './stag.config';
import { StagBuildingsSchema, StagRoomsSchema, StagScheduleSchema } from './stag.schemas';
import { mapStagRoom, type StagScheduleAction } from './stag.mapper';
import { materializeSchedule } from './stag.schedule';

const fixtures = resolve(__dirname, '../../../../../fixtures/stag');
const fixture = (path: string) => JSON.parse(readFileSync(resolve(fixtures, path), 'utf8'));
const buildings = fixture('buildings.json');
const rooms = fixture('rooms/J.json');
const schedule = fixture('schedules/J-J8.json');
const query = { buildingCode: 'J', roomCode: 'J8', year: '2026' };
const json = (body: unknown, init: ResponseInit = {}) => Response.json(body, init);
const client = (fetcher: typeof fetch, options = {}) =>
  new StagClient({ retryBaseMs: 1, maxRetryDelayMs: 10, ...options }, fetcher);

afterEach(() => vi.useRealTimers());

describe('STAG response contracts', () => {
  it('validates every saved fixture and stays compatible with the existing importers', () => {
    expect(StagBuildingsSchema.parse(buildings).ciselnikItem.length).toBe(16);
    let roomCount = 0;
    for (const file of readdirSync(resolve(fixtures, 'rooms'))) {
      for (const room of StagRoomsSchema.parse(fixture(`rooms/${file}`)).mistnostInfo) {
        expect(mapStagRoom(room).code).toBe(room.cisloMistnosti);
        roomCount++;
      }
    }
    let count = 0;
    const kinds = new Set<string>();
    for (const file of readdirSync(resolve(fixtures, 'schedules'))) {
      for (const item of StagScheduleSchema.parse(fixture(`schedules/${file}`)).rozvrhovaAkce) {
        const compatible: StagScheduleAction = item;
        materializeSchedule(compatible, new Date('2026-09-01'), new Date('2027-02-01'));
        kinds.add(item.druhAkce);
        count++;
      }
    }
    expect(roomCount).toBe(315);
    expect(count).toBe(382);
    expect([...kinds].sort()).toEqual(['G', 'J', 'R', 'Z']);
  });

  it('preserves null external IDs, one-off dates, cancellation and extra import fields', () => {
    const item = {
      ...schedule.rozvrhovaAkce[0],
      roakIdno: null,
      referencedIdno: null,
      semestr: null,
      tydenZkr: 'J',
      datum: { value: '1.11.2026' },
      nekonaSe: true,
    };
    expect(StagScheduleSchema.parse({ rozvrhovaAkce: [item] }).rozvrhovaAkce[0]).toMatchObject(item);
    expect(StagRoomsSchema.parse(rooms).mistnostInfo[0]).toHaveProperty('identifikatorBudova');
    expect(() => StagScheduleSchema.parse({})).toThrow();
  });
});

describe('live STAG regression', () => {
  it('preserves B blocks missing from the original semester fixtures', () => {
    const [block] = StagScheduleSchema.parse(fixture('edge-cases/room-block.json')).rozvrhovaAkce;
    expect(block.druhAkce).toBe('B');
    expect(block.roakIdno).toBeNull();
    expect(materializeSchedule(block, new Date('2026-12-21'), new Date('2026-12-22'))).toEqual([
      { startsAt: new Date('2026-12-21T05:00:00Z'), endsAt: new Date('2026-12-21T21:00:00Z') },
    ]);
  });
});

describe('STAG client HTTP and validation', () => {
  it('uses configured paths, explicit year and every source of room occupancy', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(buildings))
      .mockResolvedValueOnce(json(rooms))
      .mockResolvedValueOnce(json(schedule));
    const stag = client(fetcher, { baseUrl: 'https://example.test/prefix/rest2/' });
    expect((await stag.getBuildings()).items).toHaveLength(16);
    expect((await stag.getRooms('J')).items).toHaveLength(99);
    expect((await stag.getRoomSchedule(query)).items.length).toBeGreaterThan(0);
    const [url, options] = fetcher.mock.calls[2];
    const requested = new URL(String(url));
    expect(requested.pathname).toBe('/prefix/rest2/rozvrhy/getRozvrhByMistnost');
    expect(Object.fromEntries(requested.searchParams)).toEqual({
      outputFormat: 'JSON',
      budova: 'J',
      mistnost: 'J8',
      rok: '2026',
      vsechnyAkce: 'true',
      vsechnyCasyKonani: 'true',
      jenRozvrhoveAkce: 'false',
      jenBudouciAkce: 'false',
    });
    expect(options).toMatchObject({ headers: { Accept: 'application/json' }, redirect: 'manual' });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it('accepts documented HTTP 204 without parsing JSON', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    expect((await client(fetcher).getRoomSchedule(query)).items).toEqual([]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['missing envelope', () => json({})],
    ['null list', () => json({ rozvrhovaAkce: null })],
    [
      'HTML error page with 200',
      () => new Response('<html>Error</html>', { headers: { 'Content-Type': 'text/html' } }),
    ],
    ['invalid JSON', () => new Response('{broken', { headers: { 'Content-Type': 'application/json' } })],
    ['wrong room', () => json({ rozvrhovaAkce: [{ ...schedule.rozvrhovaAkce[0], mistnost: 'J1' }] })],
    ['wrong year', () => json({ rozvrhovaAkce: [{ ...schedule.rozvrhovaAkce[0], rok: '2025' }] })],
    [
      'unknown occupancy kind',
      () => json({ rozvrhovaAkce: [{ ...schedule.rozvrhovaAkce[0], druhAkce: 'UNKNOWN' }] }),
    ],
    ['wrong field type', () => json({ rozvrhovaAkce: [{ ...schedule.rozvrhovaAkce[0], roakIdno: '123' }] })],
  ])('rejects %s, never caches it or retries a broken contract', async (_name, response) => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => response());
    const stag = client(fetcher);
    await expect(stag.getRoomSchedule(query)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(stag.getRoomSchedule(query)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('rejects a wrong building and malformed capacity instead of fabricating a room', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(rooms))
      .mockResolvedValueOnce(json({ mistnostInfo: [{ ...rooms.mistnostInfo[0], kapacita: '150' }] }));
    const stag = client(fetcher);
    await expect(stag.getRooms('A')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(stag.getRooms('J')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it.each([401, 403, 404, 302])(
    'does not retry permanent HTTP %s or expose a private error body',
    async (status) => {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response('private-upstream-message', { status }));
      const error = await client(fetcher)
        .getBuildings()
        .catch((error: unknown) => error);
      expect(error).toMatchObject({ code: 'HTTP', status });
      expect(String(error)).not.toContain('private-upstream-message');
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it('limits actual streamed bytes even when Content-Length is missing', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(buildings));
    await expect(client(fetcher, { maxResponseBytes: 20 }).getBuildings()).rejects.toMatchObject({
      code: 'RESPONSE_TOO_LARGE',
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('rejects an oversized Content-Length before reading the body', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(json(buildings, { headers: { 'Content-Length': '9000' } }));
    await expect(client(fetcher, { maxResponseBytes: 8000 }).getBuildings()).rejects.toMatchObject({
      code: 'RESPONSE_TOO_LARGE',
    });
  });
});

describe('retry, timeouts and concurrency', () => {
  it('retries network and 503 failures, then returns validated data', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(json(buildings));
    expect((await client(fetcher).getBuildings()).items).toHaveLength(16);
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('stops after the configured attempt count and allows a later request to recover', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(null, { status: 502 }));
    const stag = client(fetcher);
    await expect(stag.getBuildings()).rejects.toMatchObject({ code: 'HTTP', status: 502 });
    expect(fetcher).toHaveBeenCalledTimes(3);
    fetcher.mockResolvedValueOnce(json(buildings));
    expect((await stag.getBuildings()).items).toHaveLength(16);
  });

  it('uses exponential backoff instead of immediately hammering the server', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(null, { status: 503 }));
    const result = client(fetcher, { retryBaseMs: 100, maxRetryDelayMs: 1000 })
      .getBuildings()
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(99);
    expect(fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(199);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(await result).toBeInstanceOf(StagClientError);
  });

  it.each(['1', new Date('2026-10-19T12:00:01Z').toUTCString()])(
    'respects Retry-After %s',
    async (retryAfter) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-10-19T12:00:00Z'));
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(null, {
            status: 429,
            headers: { 'Retry-After': retryAfter },
          }),
        )
        .mockResolvedValueOnce(json(buildings));
      const result = client(fetcher, { maxRetryDelayMs: 2000 }).getBuildings();
      await vi.advanceTimersByTimeAsync(999);
      expect(fetcher).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect((await result).items).toHaveLength(16);
    },
  );

  it('fails instead of retrying earlier than a long Retry-After permits', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 429,
        headers: { 'Retry-After': '3600' },
      }),
    );
    await expect(client(fetcher).getBuildings()).rejects.toMatchObject({ code: 'HTTP', status: 429 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('aborts stalled requests and releases the slot for another query', async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        (_url, options) =>
          new Promise((_resolve, reject) => {
            options!.signal!.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          }),
      )
      .mockResolvedValueOnce(json(rooms));
    const stag = client(fetcher, { timeoutMs: 100, maxAttempts: 1, maxConcurrency: 1 });
    const failed = stag.getBuildings().catch((error: unknown) => error);
    const next = stag.getRooms('J');
    await vi.advanceTimersByTimeAsync(100);
    expect(await failed).toMatchObject({ code: 'TIMEOUT' });
    expect((await next).items).toHaveLength(99);
  });

  it('shares a global HTTP limit across endpoints and includes slow body reads', async () => {
    let active = 0;
    let maxActive = 0;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      active++;
      maxActive = Math.max(maxActive, active);
      const path = new URL(String(url)).pathname;
      const payload = path.endsWith('/getCiselnik')
        ? buildings
        : path.endsWith('/getMistnostiInfo')
          ? rooms
          : { rozvrhovaAkce: [] };
      return new Response(
        new ReadableStream({
          start(controller) {
            setTimeout(() => {
              active--;
              controller.enqueue(new TextEncoder().encode(JSON.stringify(payload)));
              controller.close();
            }, 10);
          },
        }),
        { headers: { 'Content-Type': 'application/json' } },
      );
    });
    const stag = client(fetcher, { maxConcurrency: 2 });
    await Promise.all([
      stag.getBuildings(),
      stag.getRooms('J'),
      ...Array.from({ length: 6 }, (_, n) => stag.getRoomSchedule({ ...query, roomCode: `J${n}` })),
    ]);
    expect(maxActive).toBe(2);
    expect(active).toBe(0);
    expect(fetcher).toHaveBeenCalledTimes(8);
  });
});

describe('bounded cache and configuration', () => {
  it('deduplicates in-flight calls, clones results and preserves acquisition time on cache hits', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => json(buildings));
    const stag = client(fetcher);
    const [a, b] = await Promise.all([stag.getBuildings(), stag.getBuildings()]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    a.items[0].nazev = 'changed by a caller';
    expect(b.items[0].nazev).not.toBe(a.items[0].nazev);
    expect((await stag.getBuildings()).fetchedAt.getTime()).toBe(b.fetchedAt.getTime());
    expect((await stag.getBuildings()).items[0].nazev).toBe(b.items[0].nazev);
  });

  it('refreshes expired data and never falls back to stale cache after an upstream failure', async () => {
    vi.useFakeTimers();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(buildings))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(json(buildings));
    const stag = client(fetcher, { cacheTtlMs: 100, maxAttempts: 1 });
    const first = await stag.getBuildings();
    vi.setSystemTime(Date.now() + 100);
    await expect(stag.getBuildings()).rejects.toMatchObject({ code: 'HTTP' });
    expect((await stag.getBuildings()).fetchedAt.getTime()).toBeGreaterThan(first.fetchedAt.getTime());
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('bounds the LRU cache and keeps different years separate', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => json({ rozvrhovaAkce: [] }));
    const stag = client(fetcher, { cacheMaxEntries: 2 });
    await stag.getRoomSchedule(query);
    await stag.getRoomSchedule({ ...query, year: '2027' });
    await stag.getRoomSchedule(query); // recently used; retain 2026, evict 2027
    await stag.getRoomSchedule({ ...query, year: '2028' });
    await stag.getRoomSchedule(query);
    expect(fetcher).toHaveBeenCalledTimes(3);
    await stag.getRoomSchedule({ ...query, year: '2027' });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it('can disable cache and rejects invalid configuration or ambiguous academic years', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => json(buildings));
    const stag = client(fetcher, { cacheTtlMs: 0 });
    await stag.getBuildings();
    await stag.getBuildings();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(() => client(fetcher, { maxConcurrency: 0 })).toThrow();
    expect(() => client(fetcher, { baseUrl: 'file:///tmp/data' })).toThrow();
    expect(() => client(fetcher, { baseUrl: 'https://user:secret@example.test' })).toThrow();
    expect(() => stag.getRoomSchedule({ ...query, year: '2026/27' })).toThrow();
    expect(() => createStagClient(new ConfigService({ STAG_HTTP_CONCURRENCY: 'invalid' }))).toThrow();
    expect(() => createStagClient(new ConfigService({ STAG_HTTP_CONCURRENCY: '2' }))).not.toThrow();
  });
});

describe('real local HTTP transport (offline)', () => {
  let server: Server | undefined;
  afterEach(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise<void>((done) => server!.close(() => done()));
      server = undefined;
    }
  });

  it('reads fixtures through actual fetch, retries a 503 and deduplicates concurrent callers', async () => {
    let requests = 0;
    server = createServer((request, response) => {
      requests++;
      const url = new URL(request.url!, 'http://localhost');
      expect(request.headers.accept).toBe('application/json');
      if (requests === 1) {
        response.writeHead(503).end();
        return;
      }
      const payload = url.pathname.endsWith('/getCiselnik')
        ? buildings
        : url.pathname.endsWith('/getMistnostiInfo')
          ? rooms
          : schedule;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.end(JSON.stringify(payload));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No HTTP test port');
    const stag = new StagClient({ baseUrl: `http://127.0.0.1:${address.port}/rest2`, retryBaseMs: 1 });
    const [a, b] = await Promise.all([stag.getBuildings(), stag.getBuildings()]);
    expect(a).toEqual(b);
    expect(requests).toBe(2);
    expect((await stag.getRooms('J')).items).toHaveLength(99);
    expect((await stag.getRoomSchedule(query)).items.length).toBeGreaterThan(0);
    expect(requests).toBe(4);
  });

  it('aborts an actual stalled response body and lets the queued request recover', async () => {
    const bodyStarted = new Promise<void>((done) => {
      server = createServer((request, response) => {
        response.setHeader('Content-Type', 'application/json');
        if (request.url!.includes('/getCiselnik')) {
          response.write('{"ciselnikItem":[');
          done(); // Headers arrived, but the body deliberately never finishes.
        } else response.end(JSON.stringify(rooms));
      });
    });
    server!.listen(0, '127.0.0.1');
    await once(server!, 'listening');
    const address = server!.address();
    if (!address || typeof address === 'string') throw new Error('No HTTP test port');
    const stag = new StagClient({
      baseUrl: `http://127.0.0.1:${address.port}`,
      timeoutMs: 250,
      maxAttempts: 1,
      maxConcurrency: 1,
    });
    const failed = stag.getBuildings().catch((error: unknown) => error);
    await bodyStarted;
    const recovered = stag.getRooms('J');
    expect(await failed).toMatchObject({ code: 'TIMEOUT' });
    expect((await recovered).items).toHaveLength(99);
  });
});
