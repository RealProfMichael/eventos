import { z } from 'zod';
import { isoDateTime } from './common';

const codes = (max: number) =>
  z
    .array(z.string().trim().min(1).max(64))
    .min(1)
    .max(max)
    .refine((items) => new Set(items).size === items.length, 'Kódy se nesmějí opakovat.');

/** Acknowledges a background job; it does not claim that synchronization has succeeded. */
export const StagSyncRequestSchema = z
  .object({
    kind: z.enum(['catalog', 'schedules', 'full']).default('full'),
    buildingCodes: codes(8),
    roomCodes: codes(64).optional(),
    from: isoDateTime,
    to: isoDateTime,
  })
  .strict()
  .refine(
    ({ from, to }) =>
      Date.parse(from) < Date.parse(to) && Date.parse(to) - Date.parse(from) <= 92 * 86_400_000,
    { message: 'Interval musí být kladný a nejvýše 92 × 24 hodin.', path: ['to'] },
  )
  .refine((input) => input.kind !== 'catalog' || input.roomCodes === undefined, {
    message: 'Výběr místností platí jen pro rozvrhy, katalog se obnovuje po budovách.',
    path: ['roomCodes'],
  });
export type StagSyncRequest = z.infer<typeof StagSyncRequestSchema>;
export const StagSyncAcceptedSchema = z.object({ runId: z.string() });
export const StagSyncRunsQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(100).default(20) })
  .strict();
export type StagSyncRunsQuery = z.infer<typeof StagSyncRunsQuerySchema>;
export const StagSyncRunSchema = z.object({
  id: z.string(),
  kind: z.string(),
  status: z.enum(['running', 'success', 'failed']),
  startedAt: isoDateTime,
  finishedAt: isoDateTime.nullable(),
  stats: z.unknown().nullable(),
  error: z.string().nullable(),
});
export type StagSyncRun = z.infer<typeof StagSyncRunSchema>;
