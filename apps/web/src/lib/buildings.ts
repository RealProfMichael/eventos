import { facultyBuildings, type Building } from '@eventos/shared';

export { facultyBuildings };

export function buildingLabel({ code, name }: Pick<Building, 'code' | 'name'>) {
  return `${code} – ${facultyBuildings.find((faculty) => faculty.code === code)?.label ?? name}`;
}

export function orderBuildings(buildings: readonly Building[]) {
  return facultyBuildings.flatMap(({ code }) => buildings.filter((building) => building.code === code));
}
