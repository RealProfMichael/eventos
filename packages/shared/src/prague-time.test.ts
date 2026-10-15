import { describe, expect, it } from 'vitest';
import { parsePragueInput, toPragueInput } from './prague-time';
describe('Prague wall-clock input', () => {
  it('uses Prague summer and winter offsets, never the process timezone', () => {
    expect(parsePragueInput('2026-10-21T13:00')).toBe('2026-10-21T11:00:00.000Z');
    expect(parsePragueInput('2026-10-28T13:00')).toBe('2026-10-28T12:00:00.000Z');
    expect(toPragueInput('2026-10-28T12:00:00Z')).toBe('2026-10-28T13:00');
  });
  it('rejects nonexistent dates and spring times', () => {
    expect(() => parsePragueInput('2026-02-31T13:00')).toThrow();
    expect(() => parsePragueInput('2026-03-29T02:30')).toThrow();
  });
  it('requires clarification for ambiguous autumn times', () => {
    expect(() => parsePragueInput('2026-10-25T02:30')).toThrow('dvakrát');
  });
  it('preserves exact occupancy boundaries including seconds and milliseconds', () => {
    const instant = '2026-10-21T12:00:15.123Z';
    expect(toPragueInput(instant, true)).toBe('2026-10-21T14:00:15.123');
    expect(parsePragueInput(toPragueInput(instant, true))).toBe(instant);
  });
});
