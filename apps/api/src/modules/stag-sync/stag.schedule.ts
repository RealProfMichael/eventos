import { createHash } from 'node:crypto';
import { parseStagDate, parseStagDay, type StagScheduleAction } from './stag.mapper';
import { pragueDateTime } from '@eventos/shared';
import { scheduleExceptions } from './stag.exceptions';
export { pragueDateTime } from '@eventos/shared';

const dayMs = 86_400_000;
function isoWeek(date: Date): number {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / dayMs + 1) / 7);
}

/** Includes the explicit date to keep distinct occurrences of the same external reservation. */
export function scheduleSourceKey(raw: StagScheduleAction): string {
  const identity = raw.roakIdno ?? raw.referencedIdno;
  const location = `${raw.budova}:${raw.mistnost}`;
  const occurrence =
    raw.datum?.value ?? `${raw.denZkr}:${raw.datumOd?.value}:${raw.datumDo?.value}:${raw.tydenZkr}`;
  const clock = `${raw.hodinaSkutOd?.value}:${raw.hodinaSkutDo?.value}`;
  const fallback = createHash('sha256').update(JSON.stringify(raw)).digest('hex');
  return `${raw.druhAkce}:${identity ?? fallback}:${location}:${occurrence}:${clock}`;
}

export function materializeSchedule(raw: StagScheduleAction, from: Date, to: Date) {
  if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || from >= to)
    throw new Error('Neplatné období materializace');
  const exceptions = scheduleExceptions(raw.nekonaSe);
  if (exceptions.cancelled) return [];
  const startTime = raw.hodinaSkutOd?.value;
  const endTime = raw.hodinaSkutDo?.value;
  if (!startTime || !endTime) throw new Error('STAG položka nemá čas');
  const dateFrom = parseStagDate(raw.datumOd?.value ?? raw.datum?.value);
  const dateTo = parseStagDate(raw.datumDo?.value ?? raw.datum?.value);
  if (!dateFrom || !dateTo || dateFrom > dateTo) throw new Error('STAG položka má neplatné období');
  const dates: Date[] = [];
  if (raw.datum?.value) {
    const date = parseStagDate(raw.datum.value);
    if (!date || date < dateFrom || date > dateTo) throw new Error('STAG položka má neplatné datum');
    dates.push(date);
  } else if (raw.tydenZkr === 'J' && dateFrom.getTime() === dateTo.getTime()) {
    // STAG also represents a single occurrence as datumOd == datumDo without datum.
    dates.push(dateFrom);
  } else {
    const day = parseStagDay(raw.denZkr);
    if (!day || !['K', 'S', 'L'].includes(raw.tydenZkr ?? ''))
      throw new Error('Neznámé opakování STAG; dostupnost nelze potvrdit');
    const first = new Date(
      Math.max(
        dateFrom.getTime(),
        Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()) - dayMs,
      ),
    );
    const last = Math.min(dateTo.getTime(), to.getTime());
    for (let stamp = first.getTime(); stamp <= last; stamp += dayMs) {
      const date = new Date(stamp);
      if ((date.getUTCDay() || 7) !== day) continue;
      const even = isoWeek(date) % 2 === 0;
      if ((raw.tydenZkr === 'S' && !even) || (raw.tydenZkr === 'L' && even)) continue;
      dates.push(date);
    }
  }
  // Positive exceptions explicitly reinstate a date; negative ones remove only that date.
  // Date-mode responses already represent one occurrence: do not expand it again.
  for (const [stamp, occurs] of exceptions.dates)
    if (!raw.datum && occurs && stamp >= dateFrom.getTime() && stamp <= dateTo.getTime())
      dates.push(new Date(stamp));
  return [...new Set(dates.map((date) => date.getTime()))]
    .filter((stamp) => exceptions.dates.get(stamp) !== false)
    .map((stamp) => new Date(stamp))
    .map((date) => {
      const startsAt = pragueDateTime(date, startTime);
      const endsAt = pragueDateTime(date, endTime);
      if (endsAt <= startsAt) throw new Error('STAG položka má obrácený čas');
      return { startsAt, endsAt };
    })
    .filter((item) => item.startsAt < to && item.endsAt > from);
}
