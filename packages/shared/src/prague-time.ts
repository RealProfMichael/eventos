/** All wall-clock input is Prague time, independent of the browser/server timezone. */
export const PRAGUE_TIME_ZONE = 'Europe/Prague';
const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: PRAGUE_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
function localStamp(instant: number) {
  const p = Object.fromEntries(
    formatter.formatToParts(new Date(instant)).map((part) => [part.type, part.value]),
  );
  return Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second),
    new Date(instant).getUTCMilliseconds(),
  );
}

/** Resolves a calendar date + local time. Missing/ambiguous DST times require explicit input. */
export function pragueDateTime(date: Date, time: string): Date {
  const match = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(time);
  if (
    !Number.isFinite(date.getTime()) ||
    !match ||
    Number(match[1]) > 23 ||
    Number(match[2]) > 59 ||
    Number(match[3] ?? 0) > 59
  )
    throw new Error('Neplatné datum nebo čas.');
  const target = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    Number(match[1]),
    Number(match[2]),
    Number(match[3] ?? 0),
    Number((match[4] ?? '').padEnd(3, '0')),
  );
  let candidate = target;
  for (let i = 0; i < 3; i++) {
    const local = localStamp(candidate);
    if (local === target) {
      if (localStamp(candidate - 3_600_000) === target || localStamp(candidate + 3_600_000) === target)
        throw new Error('Tento čas nastává při změně času dvakrát. Zvolte jiný čas.');
      return new Date(candidate);
    }
    candidate += target - local;
  }
  throw new Error('Tento čas při přechodu na letní čas neexistuje.');
}
export function parsePragueInput(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?)$/.exec(value);
  if (!match) throw new Error('Vyplňte datum a čas.');
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (
    date.getUTCFullYear() !== Number(match[1]) ||
    date.getUTCMonth() !== Number(match[2]) - 1 ||
    date.getUTCDate() !== Number(match[3])
  )
    throw new Error('Datum neexistuje.');
  return pragueDateTime(date, match[4]).toISOString();
}
export function toPragueInput(instant: string | Date, includeSeconds = false): string {
  const date = typeof instant === 'string' ? new Date(instant) : instant;
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}${includeSeconds ? `:${parts.second}${date.getUTCMilliseconds() ? '.' + String(date.getUTCMilliseconds()).padStart(3, '0') : ''}` : ''}`;
}
export function formatPrague(
  instant: string | Date,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
): string {
  return new Intl.DateTimeFormat('cs-CZ', { ...options, timeZone: PRAGUE_TIME_ZONE }).format(
    new Date(instant),
  );
}
