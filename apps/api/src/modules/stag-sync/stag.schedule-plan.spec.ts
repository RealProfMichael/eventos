import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { StagClient } from './stag.client';
import { planRoomSchedule } from './stag.schedule-plan';
import { scheduleExceptions } from './stag.exceptions';
import { materializeSchedule } from './stag.schedule';
import { stagWindowDates } from './stag.schedule-window';

const fixture = JSON.parse(
  readFileSync(resolve(__dirname, '../../../../../fixtures/stag/edge-cases/room-block.json'), 'utf8'),
).rozvrhovaAkce[0];
const from = new Date('2026-12-20T23:00:00Z'),
  to = new Date('2026-12-21T23:00:00Z');
const location = { buildingCode: 'J', roomCode: 'J8' };

describe('complete date window', () => {
  it('converts inclusive Prague dates including the 25-hour DST day', () => {
    expect(stagWindowDates({ from, to })).toEqual({ datumOd: '21.12.2026', datumDo: '21.12.2026' });
    expect(
      stagWindowDates({ from: new Date('2026-10-24T22:00Z'), to: new Date('2026-10-25T23:00Z') }),
    ).toEqual({ datumOd: '25.10.2026', datumDo: '25.10.2026' });
  });
  it.each([new Date(NaN), from, new Date(from.getTime() + 93 * 86_400_000)])(
    'rejects invalid/excessive bounds (%s)',
    async (end) => {
      const fetcher = vi.fn<typeof fetch>();
      await expect(async () =>
        new StagClient({}, fetcher).getRoomScheduleWindow({ ...location, from, to: end }),
      ).rejects.toThrow();
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
  it('omits the year filter and retains previous-year reservations', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ rozvrhovaAkce: [fixture, { ...fixture, rok: '2025' }] }));
    const rows = await new StagClient({}, fetcher).getRoomScheduleWindow({ ...location, from, to });
    expect(rows.items.map((row) => row.rok)).toEqual(['2026', '2025']);
    const url = new URL(String(fetcher.mock.calls[0][0]));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      datumOd: '21.12.2026',
      datumDo: '21.12.2026',
      vsechnyAkce: 'true',
      jenRozvrhoveAkce: 'false',
      jenBudouciAkce: 'false',
    });
    expect(url.searchParams.has('rok')).toBe(false);
    expect(url.searchParams.has('semestr')).toBe(false);
  });
  it('rejects a response for a different room', async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json({ rozvrhovaAkce: [{ ...fixture, mistnost: 'OTHER' }] }));
    await expect(
      new StagClient({ maxAttempts: 1 }, fetcher).getRoomScheduleWindow({ ...location, from, to }),
    ).rejects.toThrow();
  });
});

describe('dated cancellation rules', () => {
  const recurring = {
    ...fixture,
    datum: null,
    datumOd: { value: '7.10.2026' },
    datumDo: { value: '21.10.2026' },
    denZkr: 'St',
    tydenZkr: 'K',
  };
  const range = [new Date('2026-10-01'), new Date('2026-11-01')] as const;
  it('removes only the cancelled date, allowing commas and parentheses in reasons', () => {
    const result = materializeSchedule(
      { ...recurring, nekonaSe: '14.10.2026: Nekoná se (nemoc, důvod (detail))' },
      ...range,
    );
    expect(result.map((item) => item.startsAt.toISOString().slice(0, 10))).toEqual([
      '2026-10-07',
      '2026-10-21',
    ]);
  });
  it('supports Odpadá and Koná se in the same value', () => {
    expect(
      materializeSchedule(
        { ...recurring, nekonaSe: '7.10.2026: Odpadá (volno),14.10.2026: Koná se (výuka)' },
        ...range,
      ),
    ).toHaveLength(2);
    expect(scheduleExceptions(true).cancelled).toBe(true);
    expect(scheduleExceptions(false).cancelled).toBe(false);
  });
  it.each([
    'unknown',
    '31.2.2026: Nekoná se (x)',
    '7.10.2026: Nekoná se (missing',
    '7.10.2026: Odpadá (x),',
    '7.10.2026: Odpadá (x),7.10.2026: Koná se (y)',
    '7.10.2026: Odpadá (x) unparsed',
  ])('rejects ambiguous exception %s', (text) => {
    expect(() => materializeSchedule({ ...recurring, nekonaSe: text }, ...range)).toThrow();
  });
  it('rejects unknown recurrence even outside the requested period', () => {
    expect(() => materializeSchedule({ ...recurring, tydenZkr: 'UNKNOWN' }, from, to)).toThrow();
  });
});

describe('room replacement plan', () => {
  it('does not expand an explicit occurrence using exceptions of other weeks', () => {
    const raw = {
      ...fixture,
      datum: { value: '21.12.2026' },
      datumOd: { value: '1.12.2026' },
      datumDo: { value: '31.12.2026' },
      nekonaSe: '22.12.2026: Koná se (náhrada)',
    };
    expect(materializeSchedule(raw, from, new Date('2026-12-23T23:00Z'))).toHaveLength(1);
  });
  it('accepts an empty schedule and B blocks with null IDs', () => {
    expect(planRoomSchedule([], location, from, to)).toEqual([]);
    expect(planRoomSchedule([fixture], location, from, to)[0].data).toMatchObject({
      sourceKind: 'B',
      stagId: null,
      semester: null,
    });
  });
  it('counts STAG consultation K as occupied time', () => {
    const [plan] = planRoomSchedule([{ ...fixture, druhAkce: 'K' }], location, from, to);
    expect(plan.data.sourceKind).toBe('K');
    expect(plan.occurrences).toHaveLength(1);
  });
  it('accepts explicit dates without redundant bounds', () => {
    expect(
      planRoomSchedule([{ ...fixture, datumOd: null, datumDo: null }], location, from, to)[0].occurrences,
    ).toHaveLength(1);
  });
  it('rejects duplicate identities and mixed rooms', () => {
    expect(() => planRoomSchedule([fixture, fixture], location, from, to)).toThrow();
    expect(() => planRoomSchedule([{ ...fixture, mistnost: 'other' }], location, from, to)).toThrow();
  });
  it.each([
    ['29.3.2026', '02:30'],
    ['25.10.2026', '02:30'],
    ['21.12.2026', '23:99'],
  ])('rejects invalid/ambiguous Prague time %s %s', (date, clock) => {
    expect(() =>
      materializeSchedule(
        {
          ...fixture,
          datum: { value: date },
          datumOd: { value: date },
          datumDo: { value: date },
          hodinaSkutOd: { value: clock },
        },
        new Date('2026-01-01'),
        new Date('2027-01-01'),
      ),
    ).toThrow();
  });
});
