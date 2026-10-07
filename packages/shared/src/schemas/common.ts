import { z } from 'zod';

/** ISO 8601 datum a čas (UTC), např. "2026-10-14T11:00:00.000Z". */
export const isoDateTime = z.string().datetime({ offset: true });

/** Časový interval – základní stavební kámen dostupnosti a konfliktů. */
export const TimeRangeFields = { startsAt: isoDateTime, endsAt: isoDateTime };
export const validTimeRange = (r: { startsAt: string; endsAt: string }) =>
  Date.parse(r.startsAt) < Date.parse(r.endsAt);
export const TimeRangeSchema = z.object(TimeRangeFields).refine(validTimeRange, {
  message: 'Začátek musí být před koncem',
  path: ['endsAt'],
});
export type TimeRange = z.infer<typeof TimeRangeSchema>;

/** Query strings arrive as strings; Boolean('false') is true and must not be used. */
export const queryBoolean = z.preprocess((value) => {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}, z.boolean());

export const validQueryRange = (r: { from: string; to: string }) => Date.parse(r.from) < Date.parse(r.to);

export const IdParamSchema = z.object({ id: z.string().min(1) });

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
});

export const paginated = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  });

/** Jednotný formát chyby vracený API. */
export const ApiErrorSchema = z.object({
  statusCode: z.number(),
  message: z.string(),
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
