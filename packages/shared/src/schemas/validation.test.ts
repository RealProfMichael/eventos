import { describe, expect, it } from 'vitest';
import { ChangePasswordSchema, RegisterRequestSchema } from './auth';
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

describe('auth input validation', () => {
  const password = 'a'.repeat(8);
  it('trims the name and ignores a role on registration', () => {
    expect(
      RegisterRequestSchema.parse({
        email: 'New.Member@Eventos.local',
        name: '  Nový člen  ',
        password,
        role: 'ADMIN',
      }),
    ).toEqual({ email: 'New.Member@Eventos.local', name: 'Nový člen', password });
  });
  it.each(['', '   '])('rejects a blank registration name (%j)', (name) => {
    expect(RegisterRequestSchema.safeParse({ email: 'new@eventos.local', name, password }).success).toBe(
      false,
    );
  });
  it.each([7, 73])('rejects a registration password of length %s', (length) => {
    expect(
      RegisterRequestSchema.safeParse({
        email: 'new@eventos.local',
        name: 'Nový člen',
        password: 'a'.repeat(length),
      }).success,
    ).toBe(false);
  });
  it('accepts 72 UTF-8 bytes and rejects a longer diacritic password', () => {
    const boundary = 'ž'.repeat(36);
    const over = `${boundary}x`;
    expect(new TextEncoder().encode(boundary)).toHaveLength(72);
    expect(new TextEncoder().encode(over).length).toBeGreaterThan(72);
    expect(
      RegisterRequestSchema.parse({ email: 'new@eventos.local', name: 'Nový člen', password: boundary })
        .password,
    ).toBe(boundary);
    const rejected = RegisterRequestSchema.safeParse({
      email: 'new@eventos.local',
      name: 'Nový člen',
      password: over,
    });
    expect(rejected.success).toBe(false);
    if (!rejected.success) {
      expect(rejected.error.issues.some((issue) => issue.message.includes('72 bajtů'))).toBe(true);
    }
  });
  it('rejects a new password equal to the current one', () => {
    const result = ChangePasswordSchema.safeParse({ currentPassword: password, newPassword: password });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues.some((issue) => issue.path[0] === 'newPassword')).toBe(true);
  });
  it('accepts a password change inside the length bounds', () => {
    expect(
      ChangePasswordSchema.parse({ currentPassword: password, newPassword: 'b'.repeat(72) }).newPassword,
    ).toHaveLength(72);
    expect(
      ChangePasswordSchema.parse({
        currentPassword: `${'ž'.repeat(36)}x`,
        newPassword: 'ž'.repeat(36),
      }).newPassword,
    ).toBe('ž'.repeat(36));
    const over = ChangePasswordSchema.safeParse({
      currentPassword: password,
      newPassword: `${'ž'.repeat(36)}x`,
    });
    expect(over.success).toBe(false);
    if (!over.success)
      expect(over.error.issues.some((issue) => issue.message.includes('72 bajtů'))).toBe(true);
  });
});
