import { z } from 'zod';
import { stagWindowDates } from './stag.schedule-window';
import {
  StagBuildingsSchema,
  StagRoomsSchema,
  StagScheduleSchema,
  StagScheduleQuerySchema,
  type StagBuilding,
  type StagRoom,
  type StagScheduleItem,
  type StagScheduleQuery,
} from './stag.schemas';

export const DEFAULT_STAG_BASE_URL = 'https://stagws.uhk.cz/ws/services/rest2';

const optionsSchema = z.object({
  baseUrl: z.string().url().default(DEFAULT_STAG_BASE_URL),
  timeoutMs: z.number().int().min(1).max(60_000).default(10_000),
  maxAttempts: z.number().int().min(1).max(5).default(3),
  maxConcurrency: z.number().int().min(1).max(16).default(4),
  retryBaseMs: z.number().int().min(1).max(5_000).default(250),
  maxRetryDelayMs: z.number().int().min(1).max(60_000).default(10_000),
  cacheTtlMs: z.number().int().min(0).max(300_000).default(60_000),
  cacheMaxEntries: z.number().int().min(1).max(128).default(32),
  maxResponseBytes: z
    .number()
    .int()
    .min(1)
    .max(32 * 1024 * 1024)
    .default(8 * 1024 * 1024),
});
export type StagClientOptions = z.input<typeof optionsSchema>;
export type StagErrorCode = 'HTTP' | 'NETWORK' | 'TIMEOUT' | 'INVALID_RESPONSE' | 'RESPONSE_TOO_LARGE';

export class StagClientError extends Error {
  constructor(
    public readonly code: StagErrorCode,
    public readonly endpoint: string,
    public readonly status?: number,
    public readonly retryAfterMs?: number,
  ) {
    // Do not expose response bodies, request credentials or personal schedule data in errors.
    super(`STAG ${endpoint}: ${code}${status === undefined ? '' : ` (HTTP ${status})`}`);
    this.name = 'StagClientError';
  }
}

export interface StagSnapshot<T> {
  items: T[];
  /** Time of the successful HTTP read. A cache hit must not make old data look freshly downloaded. */
  fetchedAt: Date;
}

/** Read-only HTTP boundary. It never writes to Prisma or claims verified schedule coverage. */
export class StagClient {
  private readonly options: z.output<typeof optionsSchema>;
  private readonly baseUrl: URL;
  private active = 0;
  private readonly waiters: Array<() => void> = [];
  private readonly pending = new Map<string, Promise<StagSnapshot<unknown>>>();
  private readonly cache = new Map<string, { snapshot: StagSnapshot<unknown>; expiresAt: number }>();

  constructor(
    options: StagClientOptions = {},
    private readonly fetcher: typeof fetch = fetch,
  ) {
    this.options = optionsSchema.parse(options);
    this.baseUrl = new URL(this.options.baseUrl);
    if (
      !['https:', 'http:'].includes(this.baseUrl.protocol) ||
      this.baseUrl.username ||
      this.baseUrl.password ||
      this.baseUrl.search ||
      this.baseUrl.hash
    ) {
      throw new Error('STAG_BASE_URL musí být HTTP(S) URL bez přihlašovacích údajů, query a fragmentu.');
    }
    this.baseUrl.pathname = this.baseUrl.pathname.replace(/\/+$/, '') + '/';
  }

  getBuildings(): Promise<StagSnapshot<StagBuilding>> {
    return this.load(
      'ciselniky/getCiselnik',
      { domena: 'BUDOVA' },
      (raw) => StagBuildingsSchema.parse(raw).ciselnikItem,
    );
  }

  getRooms(buildingCode: string): Promise<StagSnapshot<StagRoom>> {
    const building = z.string().trim().min(1).max(64).parse(buildingCode);
    return this.load('mistnost/getMistnostiInfo', { zkrBudovy: building }, (raw) => {
      const rooms = StagRoomsSchema.parse(raw).mistnostInfo;
      if (rooms.some((room) => room.zkrBudovy !== building)) throw new Error('Neočekávaná budova');
      return rooms;
    });
  }

  getRoomSchedule(input: StagScheduleQuery): Promise<StagSnapshot<StagScheduleItem>> {
    const query = StagScheduleQuerySchema.parse(input);
    // Fetch the explicit academic year, including reservations/exams/blocks and all occurrences.
    // A semester or future-only filter could silently omit an occupancy source.
    return this.load(
      'rozvrhy/getRozvrhByMistnost',
      {
        budova: query.buildingCode,
        mistnost: query.roomCode,
        rok: query.year,
        vsechnyAkce: 'true',
        vsechnyCasyKonani: 'true',
        jenRozvrhoveAkce: 'false',
        jenBudouciAkce: 'false',
      },
      (raw) => {
        const items = StagScheduleSchema.parse(raw).rozvrhovaAkce;
        if (
          items.some(
            (item) =>
              item.budova !== query.buildingCode ||
              item.mistnost !== query.roomCode ||
              item.rok !== query.year,
          )
        )
          throw new Error('Neočekávaný rozvrh');
        return items;
      },
    );
  }

  /** Date mode includes occupancy filed under other academic years; year-only reads cannot prove freedom. */
  getRoomScheduleWindow(input: { buildingCode: string; roomCode: string; from: Date; to: Date }) {
    const location = z
      .object({ buildingCode: z.string().trim().min(1).max(64), roomCode: z.string().trim().min(1).max(64) })
      .parse(input);
    return this.load(
      'rozvrhy/getRozvrhByMistnost',
      {
        budova: location.buildingCode,
        mistnost: location.roomCode,
        ...stagWindowDates(input),
        vsechnyAkce: 'true',
        jenRozvrhoveAkce: 'false',
        jenBudouciAkce: 'false',
      },
      (raw) => {
        const items = StagScheduleSchema.parse(raw).rozvrhovaAkce;
        if (
          items.some((item) => item.budova !== location.buildingCode || item.mistnost !== location.roomCode)
        )
          throw new Error('Neočekávaný rozvrh');
        return items;
      },
    );
  }

  private async load<T>(endpoint: string, query: Record<string, string>, parse: (raw: unknown) => T[]) {
    const url = new URL(endpoint, this.baseUrl);
    url.searchParams.set('outputFormat', 'JSON');
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
    const key = url.href;
    const cached = this.cache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      this.cache.delete(key);
      this.cache.set(key, cached); // Bounded LRU, not an ever-growing list of room/year queries.
      return structuredClone(cached.snapshot) as StagSnapshot<T>;
    }
    this.cache.delete(key);
    let request = this.pending.get(key);
    if (!request) {
      request = this.download(url, endpoint, parse).then((snapshot) => {
        if (this.options.cacheTtlMs > 0) {
          this.cache.set(key, {
            snapshot,
            expiresAt: snapshot.fetchedAt.getTime() + this.options.cacheTtlMs,
          });
          while (this.cache.size > this.options.cacheMaxEntries)
            this.cache.delete(this.cache.keys().next().value!);
        }
        return snapshot;
      });
      this.pending.set(key, request);
    }
    try {
      // The URL uniquely identifies both the endpoint parser and its validated query.
      // Clone for every caller, including callers sharing the same in-flight request.
      return structuredClone(await request) as StagSnapshot<T>;
    } finally {
      if (this.pending.get(key) === request) this.pending.delete(key);
    }
  }

  private async download<T>(url: URL, endpoint: string, parse: (raw: unknown) => T[]) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.withSlot(() => this.attempt(url, endpoint, parse));
      } catch (error) {
        if (!(error instanceof StagClientError)) throw error;
        const transient =
          error.code === 'NETWORK' ||
          error.code === 'TIMEOUT' ||
          (error.code === 'HTTP' && [408, 429, 500, 502, 503, 504].includes(error.status!));
        const backoff = this.options.retryBaseMs * 2 ** attempt;
        const delay = Math.max(backoff, error.retryAfterMs ?? 0);
        if (!transient || attempt + 1 >= this.options.maxAttempts || delay > this.options.maxRetryDelayMs)
          throw error;
        // Release the HTTP slot during backoff. A long Retry-After fails rather than retrying early.
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  private async withSlot<T>(run: () => Promise<T>): Promise<T> {
    if (this.active >= this.options.maxConcurrency)
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    else this.active++;
    try {
      return await run();
    } finally {
      // Hand the occupied slot directly to the next waiter, preserving the concurrency bound.
      const next = this.waiters.shift();
      if (next) next();
      else this.active--;
    }
  }

  private async attempt<T>(
    url: URL,
    endpoint: string,
    parse: (raw: unknown) => T[],
  ): Promise<StagSnapshot<T>> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    try {
      const response = await this.fetcher(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
        redirect: 'manual',
      });
      if (!response.ok) {
        const retryAfter = response.headers.get('retry-after');
        const delay =
          retryAfter === null
            ? undefined
            : /^\d+$/.test(retryAfter)
              ? Number(retryAfter) * 1000
              : Math.max(0, Date.parse(retryAfter) - Date.now());
        await response.body?.cancel();
        throw new StagClientError(
          'HTTP',
          endpoint,
          response.status,
          Number.isFinite(delay) ? delay : undefined,
        );
      }
      // STAG REST2 explicitly uses 204 for a successful empty result.
      if (response.status === 204) return { items: [], fetchedAt: new Date() };
      const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (mediaType !== 'application/json' && !mediaType?.endsWith('+json')) {
        await response.body?.cancel();
        throw new StagClientError('INVALID_RESPONSE', endpoint);
      }
      const body = await this.readBody(response, endpoint);
      try {
        return { items: parse(JSON.parse(body)), fetchedAt: new Date() };
      } catch {
        throw new StagClientError('INVALID_RESPONSE', endpoint);
      }
    } catch (error) {
      if (error instanceof StagClientError) throw error;
      throw new StagClientError(controller.signal.aborted ? 'TIMEOUT' : 'NETWORK', endpoint);
    } finally {
      clearTimeout(timeout);
    }
  }

  private async readBody(response: Response, endpoint: string) {
    const length = Number(response.headers.get('content-length'));
    if (length > this.options.maxResponseBytes) {
      await response.body?.cancel();
      throw new StagClientError('RESPONSE_TOO_LARGE', endpoint);
    }
    const reader = response.body?.getReader();
    if (!reader) throw new StagClientError('INVALID_RESPONSE', endpoint);
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > this.options.maxResponseBytes) {
          await reader.cancel();
          throw new StagClientError('RESPONSE_TOO_LARGE', endpoint);
        }
        chunks.push(value);
      }
      return Buffer.concat(chunks).toString('utf8');
    } finally {
      reader.releaseLock();
    }
  }
}
