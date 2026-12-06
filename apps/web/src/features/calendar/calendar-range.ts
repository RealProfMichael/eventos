import { parsePragueInput } from '@eventos/shared';

/**
 * FullCalendar reports the visible range as ISO strings: with a named time zone they carry no UTC offset,
 * so a plain `new Date(value)` would use the browser zone. Always return an exact UTC instant.
 */
export function toInstant(value: string): string {
  if (/(Z|[+-]\d{2}:\d{2})$/.test(value)) return new Date(value).toISOString();
  const [date, time = '00:00'] = value.split('T');
  return parsePragueInput(`${date}T${time.slice(0, 5)}`);
}
