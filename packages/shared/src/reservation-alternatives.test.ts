import { describe, expect, it } from 'vitest';
import { sameRoomSearchWindow, sameRoomSlots } from './reservation-alternatives';

// 18. 11. 2026 18:00–19:00 v Praze (UTC+1).
const original = { startsAt: '2026-11-18T17:00:00.000Z', endsAt: '2026-11-18T18:00:00.000Z' };

describe('sameRoomSearchWindow', () => {
  it('searches a week around the original start, never in the past', () => {
    expect(sameRoomSearchWindow(original, new Date('2026-11-01T00:00:00Z'))).toEqual({
      windowStart: '2026-11-11T17:00:00.000Z',
      windowEnd: '2026-11-25T18:00:00.000Z',
    });
    expect(sameRoomSearchWindow(original, new Date('2026-11-17T10:00:30Z'))?.windowStart).toBe(
      '2026-11-17T10:01:00.000Z',
    );
  });

  it('stays inside the covered schedule period and gives up when nothing fits', () => {
    const coverage = { coveredFrom: '2026-11-15T00:00:00.000Z', coveredTo: '2026-11-20T00:00:00.000Z' };
    expect(sameRoomSearchWindow(original, new Date('2026-11-01T00:00:00Z'), coverage)).toEqual({
      windowStart: '2026-11-15T00:00:00.000Z',
      windowEnd: '2026-11-20T00:00:00.000Z',
    });
    expect(
      sameRoomSearchWindow(original, new Date('2026-11-01T00:00:00Z'), {
        coveredFrom: null,
        coveredTo: '2026-11-01T00:30:00.000Z',
      }),
    ).toBeNull();
  });
});

describe('sameRoomSlots', () => {
  it('picks the nearest start in each free gap and skips the original time', () => {
    const slots = sameRoomSlots(
      [
        { startsAt: '2026-11-18T13:00:00.000Z', endsAt: '2026-11-18T15:30:00.000Z' }, // 14:00–16:30
        { startsAt: '2026-11-18T17:00:00.000Z', endsAt: '2026-11-18T18:00:00.000Z' }, // původní čas
        { startsAt: '2026-11-18T19:00:00.000Z', endsAt: '2026-11-18T23:00:00.000Z' }, // 20:00–24:00
      ],
      original,
    );
    expect(slots).toEqual([
      { startsAt: '2026-11-18T19:00:00.000Z', endsAt: '2026-11-18T20:00:00.000Z' }, // 20:00–21:00
      { startsAt: '2026-11-18T14:30:00.000Z', endsAt: '2026-11-18T15:30:00.000Z' }, // 15:30–16:30
    ]);
  });

  it('offers only daytime hours, also on following days of a long gap', () => {
    const slots = sameRoomSlots(
      [{ startsAt: '2026-11-18T20:00:00.000Z', endsAt: '2026-11-20T23:00:00.000Z' }],
      original,
      5,
    );
    // 18. 11. po 21:00 nic, 19. a 20. 11. v 18:00 místního času.
    expect(slots).toEqual([
      { startsAt: '2026-11-19T17:00:00.000Z', endsAt: '2026-11-19T18:00:00.000Z' },
      { startsAt: '2026-11-20T17:00:00.000Z', endsAt: '2026-11-20T18:00:00.000Z' },
    ]);
  });

  it('respects the limit and ignores gaps that are too short', () => {
    const gaps = [1, 2, 3, 4].map((day) => ({
      startsAt: `2026-11-${18 + day}T08:00:00.000Z`,
      endsAt: `2026-11-${18 + day}T08:30:00.000Z`,
    }));
    expect(sameRoomSlots(gaps, original)).toEqual([]);
    const long = [1, 2, 3, 4].map((day) => ({
      startsAt: `2026-11-${18 + day}T08:00:00.000Z`,
      endsAt: `2026-11-${18 + day}T10:00:00.000Z`,
    }));
    expect(sameRoomSlots(long, original)).toHaveLength(3);
  });

  it.each([
    {
      name: 'spring change (02:30 does not exist on 28. 3. 2027)',
      // So 27. 3. 2027 02:30–03:30 SEČ.
      original: { startsAt: '2027-03-27T01:30:00.000Z', endsAt: '2027-03-27T02:30:00.000Z' },
      // Ne 28. 3. 08:00–09:30 SELČ (UTC+2) a Po 29. 3. 08:00–09:30.
      gaps: [
        { startsAt: '2027-03-28T06:00:00.000Z', endsAt: '2027-03-28T07:30:00.000Z' },
        { startsAt: '2027-03-29T06:00:00.000Z', endsAt: '2027-03-29T07:30:00.000Z' },
      ],
      sunday: { startsAt: '2027-03-28T06:00:00.000Z', endsAt: '2027-03-28T07:00:00.000Z' },
    },
    {
      name: 'autumn change (02:30 happens twice on 31. 10. 2027)',
      // So 30. 10. 2027 02:30–03:30 SELČ.
      original: { startsAt: '2027-10-30T00:30:00.000Z', endsAt: '2027-10-30T01:30:00.000Z' },
      // Ne 31. 10. 08:00–09:30 SEČ (UTC+1) a Po 1. 11. 08:00–09:30.
      gaps: [
        { startsAt: '2027-10-31T07:00:00.000Z', endsAt: '2027-10-31T08:30:00.000Z' },
        { startsAt: '2027-11-01T07:00:00.000Z', endsAt: '2027-11-01T08:30:00.000Z' },
      ],
      sunday: { startsAt: '2027-10-31T07:00:00.000Z', endsAt: '2027-10-31T08:00:00.000Z' },
    },
  ])('does not fail around the $name and keeps the other alternatives', ({ original, gaps, sunday }) => {
    const slots = sameRoomSlots(gaps, original, 5);
    expect(slots).toHaveLength(2);
    expect(slots).toContainEqual(sunday);
  });
});
