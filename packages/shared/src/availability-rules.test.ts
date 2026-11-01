import { describe, expect, it } from 'vitest';
import {
  compareAvailability,
  evaluateConflicts,
  rankAvailability,
  scheduleCoverage,
  type ScheduleMetadata,
} from './availability-rules';
import { AvailabilitySearchSchema } from './schemas/availability';
import type { OccupancyItem, Room } from './schemas/catalog';
const now = new Date('2026-10-14T10:00:00Z');
const from = new Date('2026-10-21T11:00:00Z'),
  to = new Date('2026-10-21T14:00:00Z');
const meta: ScheduleMetadata = {
  scheduleSource: 'LIVE',
  scheduleSyncedAt: now,
  scheduleCoveredFrom: new Date('2026-09-01'),
  scheduleCoveredTo: new Date('2027-02-01'),
};
const room: Room = {
  id: 'r1',
  buildingId: 'b1',
  buildingCode: 'J',
  code: 'J3',
  type: 'Učebna',
  capacity: 60,
  features: ['projektor'],
  requiresApproval: false,
  isActive: true,
  source: 'STAG',
  department: null,
  floor: null,
  note: null,
};
const query = AvailabilitySearchSchema.parse({
  minCapacity: 50,
  windowStart: from.toISOString(),
  windowEnd: to.toISOString(),
  durationMinutes: 60,
});
const item = (kind: OccupancyItem['kind'], start: string, end: string): OccupancyItem => ({
  kind,
  startsAt: `2026-10-21T${start}:00Z`,
  endsAt: `2026-10-21T${end}:00Z`,
  title: 'Private',
  refId: kind,
});
const coverage = scheduleCoverage(meta, from, to, now);
describe('schedule coverage', () => {
  it('clips imported coverage to the room operating period and respects exclusive endpoints', () => {
    const limited = { ...meta, validFrom: from, validTo: to };
    expect(scheduleCoverage(limited, from, to, now)).toMatchObject({
      verified: true,
      coveredFrom: from.toISOString(),
      coveredTo: to.toISOString(),
    });
    expect(scheduleCoverage(limited, new Date(from.getTime() - 1), to, now).verified).toBe(false);
    expect(scheduleCoverage(limited, from, new Date(to.getTime() + 1), now).verified).toBe(false);
    expect(scheduleCoverage({ ...limited, scheduleCoveredFrom: null }, from, to, now).verified).toBe(false);
    expect(scheduleCoverage({ ...meta, validTo: new Date('2020-01-01') }, from, to, now)).toMatchObject({
      verified: false,
      coveredFrom: null,
      coveredTo: null,
    });
  });
  it('requires a complete interval, source and timestamp', () => {
    expect(coverage.verified).toBe(true);
    expect(scheduleCoverage({ ...meta, scheduleCoveredFrom: null }, from, to, now).verified).toBe(false);
    expect(scheduleCoverage({ ...meta, scheduleSource: null }, from, to, now).verified).toBe(false);
    expect(scheduleCoverage(meta, new Date('2026-08-31'), to, now).verified).toBe(false);
    expect(scheduleCoverage(meta, from, new Date('2027-02-02'), now).verified).toBe(false);
  });
  it('rejects stale and future LIVE syncs but identifies fixed offline data', () => {
    expect(
      scheduleCoverage({ ...meta, scheduleSyncedAt: new Date(now.getTime() - 86_400_001) }, from, to, now)
        .verified,
    ).toBe(false);
    expect(
      scheduleCoverage({ ...meta, scheduleSyncedAt: new Date(now.getTime() + 1) }, from, to, now).verified,
    ).toBe(false);
    expect(
      scheduleCoverage(
        { ...meta, scheduleSource: 'FIXTURE', scheduleSyncedAt: new Date('2020-01-01') },
        from,
        to,
        now,
      ),
    ).toMatchObject({ verified: true, source: 'FIXTURE' });
  });
});
describe('availability and conflicts', () => {
  it('combines overlapping sources and accepts touching boundaries', () => {
    const items = [
      item('SCHEDULE', '11:00', '12:00'),
      item('RESERVATION', '11:30', '12:30'),
      item('BLOCK', '13:30', '14:00'),
    ];
    expect(rankAvailability(room, coverage, items, query)?.freeSlots).toEqual([
      { startsAt: '2026-10-21T12:30:00.000Z', endsAt: '2026-10-21T13:30:00.000Z' },
    ]);
    expect(
      evaluateConflicts(room, coverage, items, {
        roomId: room.id,
        startsAt: '2026-10-21T12:30:00Z',
        endsAt: '2026-10-21T13:30:00Z',
      }).ok,
    ).toBe(true);
  });
  it('requires the whole window when no duration is specified', () => {
    expect(
      rankAvailability(room, coverage, [item('BLOCK', '12:00', '12:15')], {
        ...query,
        durationMinutes: undefined,
      }),
    ).toBeUndefined();
    expect(
      rankAvailability(room, coverage, [], { ...query, durationMinutes: undefined })?.freeSlots,
    ).toHaveLength(1);
  });
  it('never recommends inactive, undersized, unverified or mismatching rooms', () => {
    expect(rankAvailability(room, { ...coverage, verified: false }, [], query)).toBeUndefined();
    expect(rankAvailability({ ...room, isActive: false }, coverage, [], query)).toBeUndefined();
    expect(rankAvailability({ ...room, capacity: 49 }, coverage, [], query)).toBeUndefined();
    expect(rankAvailability(room, coverage, [], { ...query, features: ['PC'] })).toBeUndefined();
    expect(rankAvailability(room, coverage, [], { ...query, buildingCodes: ['A'] })).toBeUndefined();
    expect(rankAvailability(room, coverage, [], { ...query, roomType: 'Laboratoř' })).toBeUndefined();
  });
  it('reports every conflict kind without leaking an event title', () => {
    const result = evaluateConflicts(
      { ...room, isActive: false },
      { ...coverage, verified: false },
      [
        item('SCHEDULE', '11:00', '12:00'),
        item('RESERVATION', '12:00', '13:00'),
        item('BLOCK', '13:00', '14:00'),
      ],
      { roomId: room.id, startsAt: from.toISOString(), endsAt: to.toISOString(), expectedAttendees: 70 },
    );
    expect(result.conflicts.map((c) => c.kind)).toEqual([
      'INACTIVE_ROOM',
      'CAPACITY',
      'UNVERIFIED_SCHEDULE',
      'SCHEDULE',
      'RESERVATION',
      'BLOCK',
    ]);
    expect(JSON.stringify(result)).not.toContain('Private');
  });
  it('prefers capacity fit and an earlier start with deterministic tie breaking', () => {
    const fit = rankAvailability(room, coverage, [], query)!;
    const oversized = rankAvailability({ ...room, capacity: 150 }, coverage, [], query)!;
    const later = rankAvailability(room, coverage, [item('BLOCK', '11:00', '12:00')], query)!;
    expect([oversized, later, fit].sort(compareAvailability)[0]).toBe(fit);
    expect(compareAvailability(fit, { ...fit, room: { ...room, id: 'r2' } })).toBeLessThan(0);
  });
});
