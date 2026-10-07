import { z } from 'zod';

/** ISO 8601 datum a čas (UTC), např. "2026-10-14T11:00:00.000Z". */
export const isoDateTime = z.string().datetime({ offset: true });

/** Časový interval – základní stavební kámen dostupnosti a konfliktů. */
export const TimeRangeSchema = z
  .object({
    startsAt: isoDateTime,
    endsAt: isoDateTime,
  })
  .refine((r) => new Date(r.startsAt) < new Date(r.endsAt), {
    message: 'Začátek musí být před koncem',
    path: ['endsAt'],
  });
export type TimeRange = z.infer<typeof TimeRangeSchema>;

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
