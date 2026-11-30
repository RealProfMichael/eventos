import type { Building, Room } from '@eventos/shared';

// Hlavní výukové budovy pro orientaci v dostupném katalogu.
export const facultyBuildings = [
  { code: 'J', label: 'Fakulta informatiky a managementu' },
  { code: 'A', label: 'Pedagogická fakulta' },
  { code: 'S', label: 'Přírodovědecká fakulta' },
  { code: 'B', label: 'Filozofická fakulta' },
] as const;

export function buildingLabel({ code, name }: Pick<Building, 'code' | 'name'>) {
  return `${code} – ${facultyBuildings.find((faculty) => faculty.code === code)?.label ?? name}`;
}

export function orderBuildings(buildings: readonly Building[], rooms?: readonly Room[]) {
  const active = rooms && new Set(rooms.filter((room) => room.isActive).map((room) => room.buildingCode));
  const main = new Set<string>(facultyBuildings.map(({ code }) => code));
  return [
    ...facultyBuildings.flatMap(({ code }) => buildings.filter((building) => building.code === code)),
    ...buildings.filter(({ code }) => !main.has(code) && (!active || active.has(code))),
  ];
}
