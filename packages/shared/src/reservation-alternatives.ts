import { parsePragueInput, toPragueInput } from './prague-time';

/** Kolik alternativ nabídnout: jiné místnosti ve stejném čase a jiné časy ve stejné místnosti. */
export const ALTERNATIVE_LIMITS = { otherRooms: 5, sameRoom: 3 } as const;
/** V původní místnosti hledáme nejvýše tolik dní před a po původním začátku. */
export const ALTERNATIVE_SEARCH_DAYS = 7;
/** Náhradní termín ve stejné místnosti nabízíme jen v běžné denní době (pražský čas). */
export const ALTERNATIVE_DAY_HOURS = { start: '07:00', end: '21:00' } as const;

const DAY = 86_400_000;

interface Interval {
  startsAt: string;
  endsAt: string;
}

/**
 * Okno pro hledání jiného času v původní místnosti: ±ALTERNATIVE_SEARCH_DAYS kolem původního začátku,
 * jen v budoucnosti a (pokud je známé) jen v pokrytém období rozvrhu. Vrací null, když se délka nevejde.
 */
export function sameRoomSearchWindow(
  original: Interval,
  now: Date,
  coverage?: { coveredFrom: string | null; coveredTo: string | null },
): { windowStart: string; windowEnd: string } | null {
  const start = Date.parse(original.startsAt);
  const duration = Date.parse(original.endsAt) - start;
  let from = Math.max(now.getTime(), start - ALTERNATIVE_SEARCH_DAYS * DAY);
  let to = start + duration + ALTERNATIVE_SEARCH_DAYS * DAY;
  if (coverage?.coveredFrom) from = Math.max(from, Date.parse(coverage.coveredFrom));
  if (coverage?.coveredTo) to = Math.min(to, Date.parse(coverage.coveredTo));
  // Celé minuty: vyhledávání i kontrakty pracují s rozumně zaokrouhlenými časy.
  from = Math.ceil(from / 60_000) * 60_000;
  if (to - from < duration) return null;
  return { windowStart: new Date(from).toISOString(), windowEnd: new Date(to).toISOString() };
}

/** Preferovaný začátek v daný den, nebo null, když místní čas kvůli změně času neexistuje či je dvojznačný. */
function preferredStart(date: string, timeOfDay: string): number | null {
  try {
    return Date.parse(parsePragueInput(`${date}T${timeOfDay}`));
  } catch {
    return null;
  }
}

function nextPragueDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/**
 * Z volných úseků původní místnosti vybere termíny stejné délky co nejblíže původnímu začátku.
 * Z každého úseku a dne (oříznutého na denní dobu) vezme začátek nejbližší původní denní hodině;
 * výsledky řadí podle vzdálenosti od původního začátku a původní čas vynechá.
 */
export function sameRoomSlots(
  freeSlots: Interval[],
  original: Interval,
  limit: number = ALTERNATIVE_LIMITS.sameRoom,
): Interval[] {
  const origin = Date.parse(original.startsAt);
  const duration = Date.parse(original.endsAt) - origin;
  // Na každém dni míříme na stejnou denní hodinu jako původní rezervace.
  const timeOfDay = toPragueInput(new Date(origin), true).slice(11);
  const starts = new Set<number>();
  for (const slot of freeSlots) {
    const slotStart = Date.parse(slot.startsAt),
      slotEnd = Date.parse(slot.endsAt);
    let date = toPragueInput(new Date(slotStart)).slice(0, 10);
    for (let guard = 0; guard < 64; guard++) {
      const dayStart = Date.parse(parsePragueInput(`${date}T${ALTERNATIVE_DAY_HOURS.start}`));
      const dayEnd = Date.parse(parsePragueInput(`${date}T${ALTERNATIVE_DAY_HOURS.end}`));
      if (dayStart >= slotEnd) break;
      const from = Math.max(slotStart, dayStart),
        to = Math.min(slotEnd, dayEnd);
      if (to - from >= duration) {
        // Při změně času může preferovaná hodina v daný den chybět (jaro) nebo nastat dvakrát (podzim).
        // Pak místo pádu celého hledání nabídneme začátek volného úseku.
        const target = preferredStart(date, timeOfDay) ?? from;
        const candidate = Math.min(Math.max(target, from), to - duration);
        if (candidate !== origin) starts.add(candidate);
      }
      date = nextPragueDate(date);
    }
  }
  return [...starts]
    .sort((a, b) => Math.abs(a - origin) - Math.abs(b - origin) || a - b)
    .slice(0, limit)
    .map((start) => ({
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(start + duration).toISOString(),
    }));
}
