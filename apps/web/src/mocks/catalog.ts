import { OccupancyQuerySchema, OccupancyResponseSchema, RoomQuerySchema } from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { buildings, mockUser, rooms } from './data';

export const catalogHandlers = [
  http.get('*/api/buildings', ({ request }) =>
    mockUser(request) ? HttpResponse.json(buildings) : unauthorized(),
  ),
  http.get('*/api/rooms', ({ request }) => {
    if (!mockUser(request)) return unauthorized();
    const parsed = RoomQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success)
      return HttpResponse.json({ statusCode: 400, message: 'Neplatný filtr' }, { status: 400 });
    const q = parsed.data;
    return HttpResponse.json(
      rooms.filter(
        (r) =>
          (!q.buildingId || r.buildingId === q.buildingId) &&
          (!q.buildingCode || r.buildingCode === q.buildingCode) &&
          (!q.minCapacity || r.capacity >= q.minCapacity) &&
          (!q.type || r.type.toLowerCase() === q.type.toLowerCase()) &&
          (!q.feature || r.features.includes(q.feature)) &&
          (!q.q || `${r.code} ${r.note}`.toLowerCase().includes(q.q.toLowerCase())),
      ),
    );
  }),
  http.get('*/api/rooms/:id', ({ params, request }) => {
    if (!mockUser(request)) return unauthorized();
    const room = rooms.find((r) => r.id === params.id);
    return room
      ? HttpResponse.json(room)
      : HttpResponse.json({ statusCode: 404, message: 'Místnost nenalezena' }, { status: 404 });
  }),
  http.get('*/api/rooms/:id/occupancy', ({ params, request }) => {
    if (!mockUser(request)) return unauthorized();
    if (!rooms.some((r) => r.id === params.id))
      return HttpResponse.json({ statusCode: 404, message: 'Místnost nenalezena' }, { status: 404 });
    const q = OccupancyQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!q.success)
      return HttpResponse.json({ statusCode: 400, message: 'Neplatný časový rozsah' }, { status: 400 });
    return HttpResponse.json(
      OccupancyResponseSchema.parse({
        items: [],
        coverage: { verified: false, coveredFrom: null, coveredTo: null, syncedAt: null, source: null },
      }),
    );
  }),
];
