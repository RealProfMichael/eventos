import { StagClient, type StagClientOptions } from './stag.client';

/** Shared by Nest and the read-only probe; invalid numeric configuration must fail explicitly. */
export function createStagClient(config: { get<T>(key: string): T | undefined }) {
  const options: StagClientOptions = { baseUrl: config.get<string>('STAG_BASE_URL') };
  const fields = {
    STAG_HTTP_TIMEOUT_MS: 'timeoutMs',
    STAG_HTTP_MAX_ATTEMPTS: 'maxAttempts',
    STAG_HTTP_CONCURRENCY: 'maxConcurrency',
    STAG_CACHE_TTL_MS: 'cacheTtlMs',
  } as const;
  for (const [env, option] of Object.entries(fields)) {
    const value = config.get<string>(env);
    if (value !== undefined) options[option] = Number(value);
  }
  return new StagClient(options);
}
