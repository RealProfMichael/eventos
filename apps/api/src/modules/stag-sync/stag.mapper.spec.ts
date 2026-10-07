import { describe, expect, it } from 'vitest';
import { mapStagRoom, parseFeatures, parseStagDate, parseStagDay, type StagRoomInfo } from './stag.mapper';

const base: StagRoomInfo = {
  zkrBudovy: 'J',
  cisloMistnosti: 'J10',
  typ: 'Učebna',
  kapacita: 20,
  katedra: 'FIM',
  podlazi: '2',
  poznamka: '[92110] počítačová učebna PC20 (02910 - Centrum) T:US K:20',
  identifikatorMistnost: 'PAS-4265',
  adresaBudovy: 'Hradecká,1249, Hradec Králové',
  budovaGPSX: 50.2,
  budovaGPSY: 15.8,
  provozDo: null,
};

describe('stag.mapper', () => {
  it('mapuje místnost', () => {
    const r = mapStagRoom(base);
    expect(r).toMatchObject({ code: 'J10', capacity: 20, stagId: 'PAS-4265', requiresApproval: false });
    expect(r.features).toContain('PC');
  });

  it('velké místnosti vyžadují schválení', () => {
    expect(mapStagRoom({ ...base, kapacita: 150 }).requiresApproval).toBe(true);
  });

  it('parsuje vybavení', () => {
    expect(parseFeatures('posluchárna 150 osob')).toEqual(['posluchárna']);
    expect(parseFeatures(null)).toEqual([]);
  });

  it('parsuje datum a den STAG', () => {
    expect(parseStagDate('21.9.2026')?.toISOString()).toBe('2026-09-21T00:00:00.000Z');
    expect(parseStagDate('nesmysl')).toBeNull();
    expect(parseStagDay('St')).toBe(3);
  });
});
