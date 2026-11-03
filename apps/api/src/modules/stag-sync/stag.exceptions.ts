import { parseStagDate } from './stag.mapper';

/** Actual STAG strings contain dated exceptions, including nested parentheses and commas in reasons. */
export function scheduleExceptions(value: unknown): { cancelled: boolean; dates: Map<number, boolean> } {
  const text = String(value ?? '').trim();
  if (value === true || ['ano', 'a', 'true', '1'].includes(text.toLowerCase()))
    return { cancelled: true, dates: new Map() };
  if (['', 'ne', 'n', 'false', '0'].includes(text.toLowerCase()))
    return { cancelled: false, dates: new Map() };
  const dates = new Map<number, boolean>();
  let remaining = text;
  while (remaining) {
    const match = /^(\d{1,2}\.\d{1,2}\.\d{4}):\s*(Nekoná se|Odpadá|Koná se)\s*\(/iu.exec(remaining);
    const date = parseStagDate(match?.[1]);
    if (!match || !date) throw new Error('Neznámá výjimka konání STAG');
    let depth = 1;
    let end = match[0].length;
    while (end < remaining.length && depth) {
      if (remaining[end] === '(') depth++;
      if (remaining[end] === ')') depth--;
      end++;
    }
    if (depth || dates.has(date.getTime())) throw new Error('Neplatná nebo duplicitní výjimka STAG');
    dates.set(date.getTime(), match[2].toLocaleLowerCase('cs') === 'koná se');
    const tail = remaining.slice(end).trim();
    if (tail && !tail.startsWith(',')) throw new Error('Neznámý konec výjimky STAG');
    remaining = tail ? tail.slice(1).trim() : '';
    if (tail && !remaining) throw new Error('Neúplná výjimka STAG');
  }
  return { cancelled: false, dates };
}
