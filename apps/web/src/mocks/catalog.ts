import { OccupancyQuerySchema, OccupancyResponseSchema, RoomQuerySchema } from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { buildings, mockUser, rooms } from './data';
import { mockOccupancy } from './occupancy';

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
    const search = q.q?.trim().toLowerCase();
    return HttpResponse.json(
      rooms
        .filter(
          (r) =>
            r.isActive &&
            (!q.buildingId || r.buildingId === q.buildingId) &&
            (!q.buildingCode || r.buildingCode === q.buildingCode) &&
            (!q.minCapacity || r.capacity >= q.minCapacity) &&
            (!q.type || r.type.toLowerCase() === q.type.toLowerCase()) &&
            (!q.feature || r.features.includes(q.feature)) &&
            (!search ||
              [
                r.code,
                r.note,
                r.type,
                r.department,
                r.buildingCode,
                buildings.find((b) => b.id === r.buildingId)?.name,
              ].some((value) => value?.toLowerCase().includes(search))),
        )
        .sort((a, b) => a.capacity - b.capacity || a.code.localeCompare(b.code)),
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
      OccupancyResponseSchema.parse(mockOccupancy(String(params.id), q.data.from, q.data.to)),
    );
  }),
];
