import type { AdminUser, Building, EventGroup, Room } from '@eventos/shared';

export const users: AdminUser[] = [
  { id: 'admin', email: 'admin@eventos.local', name: 'Adéla Adminová', role: 'ADMIN' },
  { id: 'manager', email: 'spravce@eventos.local', name: 'Stanislav Správce', role: 'SPACE_MANAGER' },
  { id: 'organizer', email: 'organizator@eventos.local', name: 'Olga Organizátorová', role: 'ORGANIZER' },
  { id: 'member', email: 'student@eventos.local', name: 'Standa Student', role: 'MEMBER' },
];
export const mockEventGroups: EventGroup[] = [];
export const buildings: Building[] = [
  {
    id: 'b1',
    code: 'J',
    name: 'Budova J',
    address: 'Hradecká 1249',
    lat: 50.2042,
    lng: 15.8293,
    source: 'STAG',
  },
  { id: 'b2', code: 'A', name: 'Budova A', address: null, lat: null, lng: null, source: 'STAG' },
];
const room = (
  id: string,
  code: string,
  capacity: number,
  features: string[],
  building = buildings[0],
): Room => ({
  id,
  buildingId: building.id,
  buildingCode: building.code,
  code,
  type: 'Učebna',
  capacity,
  floor: '1',
  department: 'FIM',
  note: features.join(', ') || null,
  features,
  requiresApproval: capacity >= 100,
  isActive: true,
  source: 'STAG',
});
export const rooms = [
  room('r1', 'J1', 150, ['posluchárna']),
  room('r2', 'J8', 20, ['PC']),
  room('r3', 'J3', 60, ['projektor']),
  room('r4', 'A1', 60, [], buildings[1]),
];
const sessionVersions = new Map<string, number>();
export function mockToken(id: string) {
  const version = sessionVersions.get(id);
  return version ? `mock.${id}.${version}` : `mock.${id}`;
}
export function expireMockSessions(id: string) {
  sessionVersions.set(id, (sessionVersions.get(id) ?? 0) + 1);
}
export function mockUser(request: Request) {
  const token = request.headers.get('authorization');
  return users.find((user) => !user.disabledAt && token === `Bearer ${mockToken(user.id)}`);
}
