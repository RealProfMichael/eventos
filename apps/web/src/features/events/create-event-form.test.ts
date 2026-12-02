import { describe, expect, it } from 'vitest';
import { wizardDefaults, wizardTime } from './create-event-form';

const now = Date.parse('2026-01-01T00:00:00Z');
describe('UC2 Prague time', () => {
  it('shows search handoff time at minute precision if manually edited', () => {
    const selection = {
      roomId: 'r3',
      startsAt: '2026-11-18T17:00:12.345Z',
      endsAt: '2026-11-18T18:00:12.345Z',
      expectedAttendees: 30,
    };
    const defaults = wizardDefaults(selection);
    expect(defaults.roomId).toBe('r3');
    expect(defaults.expectedAttendees).toBe(30);
    expect(wizardTime(defaults, now)).toEqual({
      startsAt: '2026-11-18T17:00:00.000Z',
      endsAt: '2026-11-18T18:00:00.000Z',
    });
  });
  it.each(['2026-03-29', '2026-10-25'])('rejects missing or ambiguous Prague time on %s', (date) => {
    expect(() => wizardTime({ date, from: '02:30', to: '04:00' }, now)).toThrow();
  });
  it('uses elapsed time across the autumn clock change', () => {
    const range = wizardTime({ date: '2026-10-25', from: '01:30', to: '03:30' }, now);
    expect(Date.parse(range.endsAt) - Date.parse(range.startsAt)).toBe(3 * 3_600_000);
  });
  it('rejects past, inverted and multi-day intervals instead of silently changing the handoff', () => {
    expect(() => wizardTime({ date: '2025-12-31', from: '12:00', to: '13:00' }, now)).toThrow('budoucí');
    expect(() => wizardTime({ date: '2026-11-18', from: '20:00', to: '19:00' }, now)).toThrow();
    const defaults = wizardDefaults({
      roomId: 'r3',
      expectedAttendees: 10,
      startsAt: '2026-11-18T17:00:00Z',
      endsAt: '2026-11-19T17:00:00Z',
    });
    expect(defaults.roomId).toBe('');
    expect(() => wizardTime(defaults, now)).toThrow();
  });
});
