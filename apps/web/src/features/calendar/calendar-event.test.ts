import type { CalendarItem } from '@eventos/shared';
import { describe, expect, it } from 'vitest';
import { toEvent } from './calendar-event';

const base: CalendarItem = {
  id: 'r1',
  eventId: 'e1',
  title: 'Přednáška',
  roomCode: 'J2',
  startsAt: '2026-11-18T17:00:00.000Z',
  endsAt: '2026-11-18T18:00:00.000Z',
  status: 'CONFIRMED',
};

describe('toEvent', () => {
  it('keeps a confirmed reservation plain', () => {
    const event = toEvent(base);
    expect(event.title).toBe('Přednáška · J2');
    expect(event.classNames).toEqual([]);
    expect(event.backgroundColor).toBe('#4f46e5');
  });

  it('distinguishes confirmed reservations and published events by name and colour', () => {
    const draft = toEvent({ ...base, eventStatus: 'DRAFT' });
    const published = toEvent({ ...base, eventStatus: 'PUBLISHED' });
    expect(draft.title).toBe('Rezervace: Přednáška · J2');
    expect(published.title).toBe('Akce: Přednáška · J2');
    expect(published.backgroundColor).not.toBe(draft.backgroundColor);
  });

  it('marks a pending reservation by colour', () => {
    expect(toEvent({ ...base, status: 'PENDING' }).backgroundColor).toBe('#fef3c7');
  });

  it('marks a cancelled event by text, strike-through and colour', () => {
    const event = toEvent({ ...base, status: 'CANCELLED' });
    expect(event.title).toBe('Zrušeno: Přednáška · J2');
    expect(event.classNames).toContain('line-through');
    expect(event.backgroundColor).not.toBe(toEvent(base).backgroundColor);
    expect(event.extendedProps).toMatchObject({ eventId: 'e1', status: 'CANCELLED' });
  });
});
