import { facultyBuildingCodes } from '@eventos/shared';

/** Historical records outside the consultation catalog remain accessible by their own IDs. */
export function campusBuildingScope() {
  return process.env.EVENTOS_FACULTY_SCOPE === 'true' ? [...facultyBuildingCodes] : undefined;
}
