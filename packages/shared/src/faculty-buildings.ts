export const facultyBuildings = [
  { code: 'J', label: 'Fakulta informatiky a managementu' },
  { code: 'A', label: 'Pedagogická fakulta' },
  { code: 'S', label: 'Přírodovědecká fakulta' },
  { code: 'B', label: 'Filozofická fakulta' },
] as const;

export const facultyBuildingCodes: readonly string[] = facultyBuildings.map(({ code }) => code);
