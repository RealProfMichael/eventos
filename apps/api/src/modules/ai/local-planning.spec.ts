import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../../common/auth/decorators';
import type { CatalogService } from '../catalog/catalog.service';
import type { EventsService } from '../events/events.service';
import { LocalPlanning, planLocalQuery } from './local-planning';

const now = new Date('2026-11-30T14:00:00Z');
const user: AuthUser = { id: 'member', name: 'Student', email: 'member@example.test', role: 'MEMBER' };

describe('local planning in chat', () => {
  it('resolves the consultation prompts to a specific room or the event calendar', () => {
    for (const message of [
      'Chci tedy udělat akci zítra v J30. Jak to tam vypadá?',
      'Chci akci v J30, je volná zítra?',
    ]) {
      expect(planLocalQuery(message, [], now)).toMatchObject({
        room: { building: 'J', number: '30' },
        date: '2026-12-01',
      });
    }
    expect(planLocalQuery('Jsou nějaké už naplánované akce zítra?', [], now)).toMatchObject({
      room: undefined,
      date: '2026-12-01',
      interval: undefined,
    });
    expect(planLocalQuery('Je volná J30 2026-12-01?', [], now)).toMatchObject({ interval: undefined });
    expect(planLocalQuery('Zarezervuj J30 zítra', [], now)).toBeUndefined();
  });

  it('retains room and date when users clarify times in subsequent turns', () => {
    const history = [
      { role: 'user', text: 'Jak vypadá J30 zítra?' },
      { role: 'user', text: 'A co pozítří?' },
      { role: 'user', text: 'A od 13 hodin?' },
    ] as const;
    expect(planLocalQuery('A do 15?', history, now)).toMatchObject({
      room: { building: 'J', number: '30' },
      date: '2026-12-02',
      interval: { from: '13:00', to: '15:00' },
    });
  });

  it('uses permissions on the real calendar service boundary and never uses an arbitrary room', async () => {
    const calendar = vi.fn().mockResolvedValue([]);
    const listRooms = vi.fn();
    const service = new LocalPlanning(
      { listRooms } as unknown as CatalogService,
      { calendar } as unknown as EventsService,
    );
    const intent = planLocalQuery('Jsou zítra naplánované akce?', [], now)!;
    expect(await service.answer(intent, user)).toMatch(/V kalendáři EventOS/);
    expect(calendar).toHaveBeenCalledWith(
      {
        from: '2026-11-30T23:00:00.000Z',
        to: '2026-12-01T23:00:00.000Z',
        mine: false,
      },
      user,
    );
    expect(listRooms).not.toHaveBeenCalled();
  });

  it('matches the catalog identifier and confirms only free gaps with verified coverage', async () => {
    const listRooms = vi.fn().mockResolvedValue([
      { id: 'db-j30', code: 'J30' },
      { id: 'other', code: 'J301' },
    ]);
    const getOccupancy = vi.fn().mockResolvedValue({
      items: [{ startsAt: '2026-12-01T12:00:00.000Z', endsAt: '2026-12-01T13:00:00.000Z' }],
      coverage: { verified: true, source: 'LIVE' },
    });
    const service = new LocalPlanning(
      { listRooms, getOccupancy } as unknown as CatalogService,
      {} as EventsService,
    );
    const intent = planLocalQuery('Je volná J30 zítra od 12 do 15?', [], now)!;
    expect(await service.answer(intent, user)).toContain('12:00–13:00, 14:00–15:00');
    expect(getOccupancy.mock.calls[0][0]).toBe('db-j30');
    getOccupancy.mockResolvedValue({ items: [], coverage: { verified: false } });
    expect(await service.answer(intent, user)).toContain('Volno nemohu potvrdit');
  });
});
