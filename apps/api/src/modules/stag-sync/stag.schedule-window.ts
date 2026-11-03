import { z } from 'zod';
import { toPragueInput } from '@eventos/shared';

/** Explicit UTC coverage, bounded to keep source responses and DB transactions manageable. */
export const ScheduleWindowSchema = z
  .object({ from: z.date(), to: z.date() })
  .refine(
    ({ from, to }) => from < to && to.getTime() - from.getTime() <= 92 * 86_400_000,
    'Rozvrh vyžaduje kladný interval nejvýše 92 dní.',
  );

/** STAG uses inclusive Prague calendar dates, EventOS uses a half-open UTC interval. */
export function stagWindowDates(input: { from: Date; to: Date }) {
  const { from, to } = ScheduleWindowSchema.parse(input);
  const format = (date: Date) => {
    const [year, month, day] = toPragueInput(date).slice(0, 10).split('-');
    return `${day}.${month}.${year}`;
  };
  return { datumOd: format(from), datumDo: format(new Date(to.getTime() - 1)) };
}
