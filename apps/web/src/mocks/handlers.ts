import type { Building, LoginResponse, Room, User } from '@eventos/shared';
import { http, HttpResponse } from 'msw';

/**
 * MSW mocky – frontend může vyvíjet bez běžícího backendu (VITE_USE_MOCKS=true v .env.local).
 * Pravidlo: když děláš FE pro endpoint, který ještě neexistuje, přidej sem mock podle schématu v @eventos/shared.
 */
const demoUser: User = { id: 'u1', email: 'organizator@eventos.local', name: 'Olga Organizátorová', role: 'ORGANIZER' };

const buildings: Building[] = [
  { id: 'b1', code: 'J', name: 'Budova J', address: 'Hradecká 1249', lat: 50.2042, lng: 15.8293, source: 'STAG' },
];

const room = (id: string, code: string, capacity: number, features: string[] = []): Room => ({
  id,
  buildingId: 'b1',
  buildingCode: 'J',
  code,
  type: 'Učebna',
  capacity,
  floor: '1',
  department: 'FIM',
  note: null,
  features,
  requiresApproval: capacity >= 100,
  isActive: true,
  source: 'STAG',
});

const rooms: Room[] = [room('r1', 'J1', 150, ['posluchárna']), room('r2', 'J8', 20, ['PC']), room('r3', 'J3', 60)];

export const handlers = [
  http.post('/api/auth/login', () =>
    HttpResponse.json<LoginResponse>({ accessToken: 'mock-token', user: demoUser }),
  ),
  http.get('/api/auth/me', () => HttpResponse.json(demoUser)),
  http.get('/api/buildings', () => HttpResponse.json(buildings)),
  http.get('/api/rooms', ({ request }) => {
    const min = Number(new URL(request.url).searchParams.get('minCapacity') ?? 0);
    return HttpResponse.json(rooms.filter((r) => r.capacity >= min));
  }),
];
