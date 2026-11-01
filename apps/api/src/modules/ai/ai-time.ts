import { z } from 'zod';
import {
  PRAGUE_TIME_ZONE,
  TimeRangeSchema,
  formatPrague,
  parsePragueInput,
  toPragueInput,
  type TimeRange,
} from '@eventos/shared';

export interface AiTimeContext {
  readonly nowUtc: string;
  readonly timeZone: typeof PRAGUE_TIME_ZONE;
  readonly localDateTime: string;
  readonly localDate: string;
  readonly weekday: string;
  readonly tomorrowDate: string;
  readonly weekStartDate: string;
  readonly weekEndDate: string;
}

/** Explicit clock input keeps prompts fresh and tests independent of the system clock. */
export function createAiTimeContext(now: Date): AiTimeContext {
  if (!Number.isFinite(now.getTime())) throw new RangeError('Neplatný aktuální okamžik.');
  const localDateTime = toPragueInput(now, true);
  const localDate = localDateTime.slice(0, 10);
  // UTC represents calendar dates here, not Prague midnight instants. Never add 24h to `now`.
  const calendarDate = new Date(`${localDate}T00:00:00.000Z`);
  const mondayOffset = (calendarDate.getUTCDay() + 6) % 7;
  const dateAfter = (days: number): string => {
    const date = new Date(calendarDate);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  return {
    nowUtc: now.toISOString(),
    timeZone: PRAGUE_TIME_ZONE,
    localDateTime,
    localDate,
    weekday: formatPrague(now, { weekday: 'long' }),
    tomorrowDate: dateAfter(1),
    weekStartDate: dateAfter(-mondayOffset),
    weekEndDate: dateAfter(6 - mondayOffset),
  };
}

/** Time-specific section to compose with the agent's existing system prompt on every turn. */
export function buildAiTimePrompt(now: Date): string {
  const time = createAiTimeContext(now);
  return `Časový kontext EventOS:
Aktuální okamžik UTC: ${time.nowUtc}.
Časová zóna univerzity: ${time.timeZone}.
Místní datum a čas: ${time.localDateTime}; den v týdnu: ${time.weekday}.
Dnes: ${time.localDate}. Zítra: ${time.tomorrowDate}.
Tento kalendářní týden (pondělí až neděle, včetně): ${time.weekStartDate} až ${time.weekEndDate}.
U nejednoznačného „ve středu“ nebo „příští středu“ si nech upřesnit konkrétní datum.
Pokud chybí datum, čas nebo délka akce, doptáš se. Chybějící údaje nevymýšlej.
Upřesněné místní datum a čas nech před voláním nástroje převést a ověřit serverem.
Při změně letního času neexistující nebo dvojznačnou hodinu neposouvej; vyžádej jednoznačný termín.
Interval je [začátek, konec) a začátek musí být před koncem. Časy uživateli zobrazuj v Europe/Prague.`;
}

const LocalTimeRangeInputSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    from: z.string().regex(/^\d{2}:\d{2}$/),
    to: z.string().regex(/^\d{2}:\d{2}$/),
  })
  .strict();

/** Validate an already clarified, same-day Prague interval. This is not a natural-language parser. */
export function resolveAiTimeRange(input: unknown): TimeRange {
  const { date, from, to } = LocalTimeRangeInputSchema.parse(input);
  return TimeRangeSchema.parse({
    startsAt: parsePragueInput(`${date}T${from}`),
    endsAt: parsePragueInput(`${date}T${to}`),
  });
}
