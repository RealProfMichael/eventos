import { describe, expect, it } from 'vitest';
import { StagSyncRequestSchema, StagSyncRunsQuerySchema } from './stag';
const input = { buildingCodes: ['J'], from: '2026-10-21T00:00Z', to: '2026-10-22T00:00Z' };
describe('sync input contract', () => {
  it('requires explicit bounded scope and supports a catalog-only run', () => {
    expect(StagSyncRequestSchema.parse(input).kind).toBe('full');
    expect(StagSyncRequestSchema.parse({ ...input, kind: 'catalog' }).kind).toBe('catalog');
  });
  it.each([
    { buildingCodes: [] },
    { buildingCodes: ['J', 'J'] },
    { to: input.from },
    { to: '2027-10-22T00:00Z' },
    { roomCodes: [] },
    { kind: 'catalog', roomCodes: ['J8'] },
    { unexpected: true },
  ])('rejects invalid scope %s', (extra) => {
    expect(StagSyncRequestSchema.safeParse({ ...input, ...extra }).success).toBe(false);
  });
  it('bounds history query results', () => {
    expect(StagSyncRunsQuerySchema.parse({}).limit).toBe(20);
    expect(StagSyncRunsQuerySchema.parse({ limit: '100' }).limit).toBe(100);
    expect(StagSyncRunsQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
  });
});
