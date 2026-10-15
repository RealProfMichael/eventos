import { describe, expect, it } from 'vitest';
import { AvailabilitySearchSchema } from '@eventos/shared';
import { selectionForGap, weekRange } from './search-time';
describe('search handoff and week calendar', () => {
  it('builds a Prague week across the autumn clock change', () => {
    const range = weekRange('2026-10-25');
    expect(range).toEqual({ from: '2026-10-18T22:00:00.000Z', to: '2026-10-25T23:00:00.000Z' });
    expect((Date.parse(range.to) - Date.parse(range.from)) / 3_600_000).toBe(169);
  });
  it('keeps chosen duration and capacity and rejects a selection outside its gap', () => {
    const query = AvailabilitySearchSchema.parse({
      minCapacity: 50,
      windowStart: '2026-10-21T11:00:00Z',
      windowEnd: '2026-10-21T14:00:00Z',
      durationMinutes: 60,
    });
    const gap = { startsAt: '2026-10-21T12:00:00Z', endsAt: '2026-10-21T14:00:00Z' };
    expect(selectionForGap('r1', query, gap, '2026-10-21T14:30')).toEqual({
      roomId: 'r1',
      expectedAttendees: 50,
      startsAt: '2026-10-21T12:30:00.000Z',
      endsAt: '2026-10-21T13:30:00.000Z',
    });
    expect(() => selectionForGap('r1', query, gap, '2026-10-21T15:30')).toThrow('nevejde');
  });
});
