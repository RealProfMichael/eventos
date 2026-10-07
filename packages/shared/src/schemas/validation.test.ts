import { describe, expect, it } from 'vitest';
import { AvailabilitySearchSchema, ConflictCheckSchema } from './availability';
import {
  CalendarQuerySchema,
  CreateReservationSchema,
  CreateRoomBlockSchema,
  validateReservationChange,
} from './events';

const startsAt = '2026-10-14T13:00:00Z';
const endsAt = '2026-10-14T16:00:00Z';
describe('business input validation', () => {
  it.each(['false', false])('parses false without truthiness coercion (%s)', (mine) => {
    expect(CalendarQuerySchema.parse({ from: startsAt, to: endsAt, mine }).mine).toBe(false);
  });
  it('rejects an unknown boolean query', () => {
    expect(CalendarQuerySchema.safeParse({ from: startsAt, to: endsAt, mine: 'anything' }).success).toBe(
      false,
    );
  });
  it.each([endsAt, startsAt])('rejects reversed and zero-length reservations (%s)', (start) => {
    const range = { startsAt: start, endsAt: startsAt };
    expect(CreateReservationSchema.safeParse({ eventId: 'e1', roomId: 'r1', ...range }).success).toBe(false);
    expect(CreateRoomBlockSchema.safeParse({ roomId: 'r1', reason: 'údržba', ...range }).success).toBe(false);
    expect(ConflictCheckSchema.safeParse({ roomId: 'r1', ...range }).success).toBe(false);
  });
  it('validates a PATCH against the existing boundary', () => {
    expect(() => validateReservationChange({ startsAt, endsAt }, { startsAt: endsAt })).toThrow();
  });
  it('rejects duration longer than the search window', () => {
    expect(
      AvailabilitySearchSchema.safeParse({
        minCapacity: 50,
        windowStart: startsAt,
        windowEnd: endsAt,
        durationMinutes: 181,
      }).success,
    ).toBe(false);
  });
});
