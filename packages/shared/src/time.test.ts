import { describe, expect, it } from 'vitest';
import { freeGaps, intervalsOverlap } from './time';

const t = (hhmm: string) => new Date(`2026-10-14T${hhmm}:00.000Z`);
const iv = (a: string, b: string) => ({ start: t(a), end: t(b) });

describe('intervalsOverlap', () => {
  it('detekuje překryv', () => {
    expect(intervalsOverlap(iv('10:00', '12:00'), iv('11:00', '13:00'))).toBe(true);
  });
  it('dotyk hranou není konflikt', () => {
    expect(intervalsOverlap(iv('10:00', '12:00'), iv('12:00', '13:00'))).toBe(false);
  });
  it('vnořený interval je překryv', () => {
    expect(intervalsOverlap(iv('10:00', '16:00'), iv('11:00', '12:00'))).toBe(true);
  });
});

describe('freeGaps', () => {
  it('vrátí celé okno, když nic neblokuje', () => {
    expect(freeGaps(iv('13:00', '16:00'), [])).toEqual([iv('13:00', '16:00')]);
  });
  it('odečte obsazené bloky a sloučí překryvy', () => {
    const gaps = freeGaps(iv('08:00', '18:00'), [
      iv('09:00', '10:30'),
      iv('10:00', '11:00'),
      iv('14:00', '15:00'),
    ]);
    expect(gaps).toEqual([iv('08:00', '09:00'), iv('11:00', '14:00'), iv('15:00', '18:00')]);
  });
  it('vyfiltruje příliš krátké mezery', () => {
    const gaps = freeGaps(iv('08:00', '12:00'), [iv('08:30', '11:00')], 60);
    expect(gaps).toEqual([iv('11:00', '12:00')]);
  });
});
