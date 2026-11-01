import { describe, expect, it } from 'vitest';
import { createAiTimeContext, buildAiTimePrompt, resolveAiTimeRange } from './ai-time';

describe('AI Prague time context', () => {
  it('uses the Prague date across UTC midnight and preserves the supplied clock', () => {
    const now = new Date('2026-10-28T23:30:15.123Z');
    expect(createAiTimeContext(now)).toEqual({
      nowUtc: '2026-10-28T23:30:15.123Z',
      timeZone: 'Europe/Prague',
      localDateTime: '2026-10-29T00:30:15.123',
      localDate: '2026-10-29',
      weekday: 'čtvrtek',
      tomorrowDate: '2026-10-30',
      weekStartDate: '2026-10-26',
      weekEndDate: '2026-11-01',
    });
    expect(now.toISOString()).toBe('2026-10-28T23:30:15.123Z');
  });

  it.each([
    ['2027-01-03T12:00:00Z', 'neděle', '2026-12-28', '2027-01-03', '2027-01-04'],
    ['2027-01-04T00:00:00Z', 'pondělí', '2027-01-04', '2027-01-10', '2027-01-05'],
    ['2028-02-28T12:00:00Z', 'pondělí', '2028-02-28', '2028-03-05', '2028-02-29'],
    ['2028-02-29T12:00:00Z', 'úterý', '2028-02-28', '2028-03-05', '2028-03-01'],
  ])('handles calendar boundaries at %s', (instant, weekday, weekStartDate, weekEndDate, tomorrowDate) => {
    expect(createAiTimeContext(new Date(instant))).toMatchObject({
      weekday,
      weekStartDate,
      weekEndDate,
      tomorrowDate,
    });
  });

  it.each([
    ['2026-03-28T23:30:00Z', '2026-03-29T00:30:00', '2026-03-30'],
    ['2026-03-29T01:30:00Z', '2026-03-29T03:30:00', '2026-03-30'],
    ['2026-10-24T22:30:00Z', '2026-10-25T00:30:00', '2026-10-26'],
    ['2026-10-25T01:30:00Z', '2026-10-25T02:30:00', '2026-10-26'],
  ])('keeps tomorrow a calendar date across DST at %s', (instant, localDateTime, tomorrowDate) => {
    expect(createAiTimeContext(new Date(instant))).toMatchObject({ localDateTime, tomorrowDate });
  });

  it('refreshes the prompt from the supplied time rather than capturing process startup', () => {
    const beforeMidnight = buildAiTimePrompt(new Date('2026-10-28T22:59:59Z'));
    const afterMidnight = buildAiTimePrompt(new Date('2026-10-28T23:00:00Z'));
    expect(beforeMidnight).toContain('Dnes: 2026-10-28. Zítra: 2026-10-29.');
    expect(afterMidnight).toContain('Dnes: 2026-10-29. Zítra: 2026-10-30.');
    expect(afterMidnight).toContain('2026-10-26 až 2026-11-01');
  });

  it('rejects an invalid clock before constructing a prompt', () => {
    expect(() => createAiTimeContext(new Date(NaN))).toThrow(RangeError);
    expect(() => buildAiTimePrompt(new Date(NaN))).toThrow(RangeError);
  });
});

describe('clarified AI time ranges', () => {
  it.each([
    ['2026-10-21', '2026-10-21T11:00:00.000Z', '2026-10-21T14:00:00.000Z'],
    ['2026-10-28', '2026-10-28T12:00:00.000Z', '2026-10-28T15:00:00.000Z'],
  ])('converts explicit Wednesday 13–16 on %s using the correct offset', (date, startsAt, endsAt) => {
    expect(resolveAiTimeRange({ date, from: '13:00', to: '16:00' })).toEqual({ startsAt, endsAt });
  });

  it('resolves tomorrow from the local date across a month boundary', () => {
    const { tomorrowDate } = createAiTimeContext(new Date('2026-10-31T12:00:00Z'));
    expect(resolveAiTimeRange({ date: tomorrowDate, from: '13:00', to: '16:00' })).toEqual({
      startsAt: '2026-11-01T12:00:00.000Z',
      endsAt: '2026-11-01T15:00:00.000Z',
    });
  });

  it.each([
    { date: '2026-10-28', from: '16:00', to: '13:00' },
    { date: '2026-10-28', from: '13:00', to: '13:00' },
    { date: '2026-10-28', from: '23:00', to: '01:00' },
    { date: '2026-02-29', from: '13:00', to: '16:00' },
    { date: '2026-04-31', from: '13:00', to: '16:00' },
    { date: '2026-10-28', from: '24:00', to: '25:00' },
    { date: '2026-10-28', from: '13:60', to: '16:00' },
    { date: 've středu', from: '13:00', to: '16:00' },
    { date: '2026-10-28', from: '13:00' },
    { date: '2026-10-28', from: '13:00Z', to: '16:00Z' },
    { date: '2026-10-28', from: '13:00', to: '16:00', timeZone: 'UTC' },
    null,
  ])('rejects invalid, underspecified or overnight input: %j', (input) => {
    expect(() => resolveAiTimeRange(input)).toThrow();
  });

  it('requires clarification when either boundary falls in a missing or repeated hour', () => {
    for (const date of ['2026-03-29', '2026-10-25']) {
      expect(() => resolveAiTimeRange({ date, from: '02:30', to: '04:00' })).toThrow();
      expect(() => resolveAiTimeRange({ date, from: '01:00', to: '02:30' })).toThrow();
    }
  });

  it.each([
    ['2026-03-29', 1],
    ['2026-10-25', 3],
  ])('uses elapsed time across DST on %s instead of subtracting wall-clock hours', (date, hours) => {
    const range = resolveAiTimeRange({ date, from: '01:30', to: '03:30' });
    expect(Date.parse(range.endsAt) - Date.parse(range.startsAt)).toBe(hours * 3_600_000);
  });
});
