import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { StagScheduleAction } from './stag.mapper';
import { parseStagDate } from './stag.mapper';
import { materializeSchedule, pragueDateTime, scheduleSourceKey } from './stag.schedule';

const directory = resolve(process.cwd(), '../../fixtures/stag/schedules');
const rows = readdirSync(directory).flatMap(
  (name) => JSON.parse(readFileSync(resolve(directory, name), 'utf8')).rozvrhovaAkce as StagScheduleAction[],
);
const from = new Date('2026-09-01T00:00:00Z');
const to = new Date('2027-02-01T00:00:00Z');
describe('STAG schedules against sanitized source fixtures', () => {
  it('uses only neutral subject codes in committed schedule fixtures', () => {
    for (const row of rows) {
      if (row.predmet != null) expect(row.predmet).toMatch(/^DEMO-\d{3}$/);
    }
  });
  it('materializes every source kind, including records without roakIdno', () => {
    const kinds = new Set<string>();
    for (const row of rows) {
      kinds.add(row.druhAkce);
      expect(() => materializeSchedule(row, from, to)).not.toThrow();
    }
    expect([...kinds].sort()).toEqual(['G', 'J', 'R', 'Z']);
    expect(rows.filter((row) => row.roakIdno === null).length).toBe(95);
  });
  it('keeps source keys unique and repeatable', () => {
    const keys = rows.map(scheduleSourceKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(rows.map(scheduleSourceKey)).toEqual(keys);
  });
  it('applies the Prague UTC offset on both sides of the autumn DST change', () => {
    expect(pragueDateTime(new Date('2026-10-21'), '13:00').toISOString()).toBe('2026-10-21T11:00:00.000Z');
    expect(pragueDateTime(new Date('2026-10-28'), '13:00').toISOString()).toBe('2026-10-28T12:00:00.000Z');
  });
  it('never invents unknown recurrence rules', () => {
    expect(() => materializeSchedule({ ...rows[0], datum: null, tydenZkr: 'J' }, from, to)).toThrow();
  });
  it('handles odd/even weeks and cancelled source records', () => {
    const row = {
      ...rows[0],
      datum: null,
      denZkr: 'St',
      datumOd: { value: '7.10.2026' },
      datumDo: { value: '21.10.2026' },
    };
    const even = materializeSchedule({ ...row, tydenZkr: 'S' }, from, to);
    const odd = materializeSchedule({ ...row, tydenZkr: 'L' }, from, to);
    expect(even).toHaveLength(1);
    expect(odd).toHaveLength(2);
    expect(materializeSchedule({ ...row, tydenZkr: 'K', nekonaSe: 'ano' }, from, to)).toEqual([]);
  });
  it('rejects impossible dates', () => {
    expect(parseStagDate('31.2.2026')).toBeNull();
    expect(parseStagDate('29.2.2024')?.toISOString()).toBe('2024-02-29T00:00:00.000Z');
  });
});
