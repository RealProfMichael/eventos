import { describe, expect, it } from 'vitest';
import { toInstant } from './calendar-range';

describe('toInstant', () => {
  it('reads offset-less FullCalendar strings as Prague wall-clock time', () => {
    expect(toInstant('2026-11-01')).toBe('2026-10-31T23:00:00.000Z');
    expect(toInstant('2026-07-01T00:00:00')).toBe('2026-06-30T22:00:00.000Z');
  });
  it('keeps the 25-hour autumn day: midnight before and after the change differ by 25 hours', () => {
    const start = Date.parse(toInstant('2026-10-25'));
    const end = Date.parse(toInstant('2026-10-26'));
    expect(end - start).toBe(25 * 3_600_000);
  });
  it('keeps strings that already carry an offset', () => {
    expect(toInstant('2026-11-18T18:00:00+01:00')).toBe('2026-11-18T17:00:00.000Z');
    expect(toInstant('2026-11-18T17:00:00Z')).toBe('2026-11-18T17:00:00.000Z');
  });
});
