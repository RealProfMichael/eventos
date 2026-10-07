/**
 * Čistě funkční pomocníci pro práci s časovými intervaly.
 * Používá je availability engine (BE) i UI (FE). Pokryté testy v time.test.ts.
 */
export interface Interval {
  start: Date;
  end: Date;
}

/** Dva intervaly se překrývají, pokud a.start < b.end && b.start < a.end (dotyk hranou není konflikt). */
export function intervalsOverlap(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Vrátí volné mezery v okně `window` po odečtení obsazených intervalů `busy`.
 * Výsledek je seřazený a obsahuje jen mezery dlouhé alespoň `minMinutes`.
 */
export function freeGaps(window: Interval, busy: Interval[], minMinutes = 0): Interval[] {
  const sorted = busy
    .filter((b) => intervalsOverlap(b, window))
    .map((b) => ({
      start: new Date(Math.max(b.start.getTime(), window.start.getTime())),
      end: new Date(Math.min(b.end.getTime(), window.end.getTime())),
    }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const gaps: Interval[] = [];
  let cursor = window.start;
  for (const b of sorted) {
    if (b.start > cursor) gaps.push({ start: cursor, end: b.start });
    if (b.end > cursor) cursor = b.end;
  }
  if (cursor < window.end) gaps.push({ start: cursor, end: window.end });

  const minMs = minMinutes * 60_000;
  return gaps.filter((g) => g.end.getTime() - g.start.getTime() >= minMs);
}
