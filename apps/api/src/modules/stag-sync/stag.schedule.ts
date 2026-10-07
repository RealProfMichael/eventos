import { createHash } from 'node:crypto';
import { parseStagDate, parseStagDay, type StagScheduleAction } from './stag.mapper';

const dayMs = 86_400_000;
const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Prague',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Calendar date is separate from a UTC instant; DST is resolved using Prague's IANA zone. */
export function pragueDateTime(date: Date, time: string): Date {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) throw new Error(`Neplatný čas STAG: ${time}`);
  const target = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    Number(match[1]),
    Number(match[2]),
  );
  let candidate = target;
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(candidate)).map((p) => [p.type, p.value]),
    );
    const local = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    if (local === target) return new Date(candidate);
    candidate += target - local;
  }
  throw new Error('Čas STAG neexistuje kvůli změně letního času');
}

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
  if (['ano', 'a', 'true', '1'].includes(String(raw.nekonaSe).toLowerCase()) || raw.nekonaSe === true)
    return [];
  const startTime = raw.hodinaSkutOd?.value;
  const endTime = raw.hodinaSkutDo?.value;
  if (!startTime || !endTime) throw new Error('STAG položka nemá čas');
  const dateFrom = parseStagDate(raw.datumOd?.value);
  const dateTo = parseStagDate(raw.datumDo?.value);
  if (!dateFrom || !dateTo || dateFrom > dateTo) throw new Error('STAG položka má neplatné období');
  const dates: Date[] = [];
  if (raw.datum?.value) {
    const date = parseStagDate(raw.datum.value);
    if (!date) throw new Error('STAG položka má neplatné datum');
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
  return dates
    .map((date) => {
      const startsAt = pragueDateTime(date, startTime);
      const endsAt = pragueDateTime(date, endTime);
      if (endsAt <= startsAt) throw new Error('STAG položka má obrácený čas');
      return { startsAt, endsAt };
    })
    .filter((item) => item.startsAt < to && item.endsAt > from);
}
