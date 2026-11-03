import { describe, expect, it } from 'vitest';
import { CreateEventSchema, UpdateEventSchema } from './events';

describe('event PostgreSQL Int inputs', () => {
  it.each(['expectedAttendees', 'capacityLimit'])('bounds %s for create and PATCH', (field) => {
    for (const value of [1, 2_147_483_647]) {
      expect(
        CreateEventSchema.safeParse({ title: 'Boundary', expectedAttendees: 1, [field]: value }).success,
      ).toBe(true);
      expect(UpdateEventSchema.safeParse({ [field]: value }).success).toBe(true);
    }
    for (const value of [0, -1, 1.5, 2_147_483_648, Number.MAX_SAFE_INTEGER]) {
      expect(
        CreateEventSchema.safeParse({ title: 'Invalid', expectedAttendees: 1, [field]: value }).success,
      ).toBe(false);
      expect(UpdateEventSchema.safeParse({ [field]: value }).success).toBe(false);
    }
  });
});
