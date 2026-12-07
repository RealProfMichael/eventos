import {
  AdminRoomListSchema,
  AdminRoomQuerySchema,
  AdminRoomSchema,
  AdminRoomUpdateSchema,
  OccupancyQuerySchema,
  OccupancyResponseSchema,
  RoomQuerySchema,
  type AdminRoom,
  type Room,
} from '@eventos/shared';
import { http, HttpResponse } from 'msw';
import { unauthorized } from './auth';
import { buildings, mockUser, rooms } from './data';
import { mockOccupancy } from './occupancy';
import { mockEvents } from './event-data';

const originalRoomSettings = new Map(
  rooms.map((room) => [room.id, { active: room.isActive, approval: room.requiresApproval }]),
);
const roomSettings = new Map<string, Pick<AdminRoom, 'archivedAt' | 'approvalOverride'>>();
const problem = (status: number, message: string) =>
  HttpResponse.json({ statusCode: status, message }, { status });
function adminOnly(request: Request) {
  const user = mockUser(request);
  if (!user) return unauthorized();
  if (user.role !== 'ADMIN') return problem(403, 'Na tuto akci nemáte oprávnění.');
}
function adminRoom(room: Room) {
  return AdminRoomSchema.parse({
    ...room,
    catalogActive: originalRoomSettings.get(room.id)?.active ?? room.isActive,
    archivedAt: null,
    approvalOverride: null,
    ...roomSettings.get(room.id),
  });
}

export const catalogHandlers = [
  http.get('*/api/admin/rooms', ({ request }) => {
    const denied = adminOnly(request);
    if (denied) return denied;
    const parsed = AdminRoomQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return problem(400, 'Neplatný filtr.');
    const { q = '', page, pageSize, status } = parsed.data;
    const term = q.toUpperCase();
    const found = rooms
      .filter(
        (room) =>
          (status === 'ALL' || room.isActive === (status === 'ACTIVE')) &&
          (room.code.toUpperCase().includes(term) || room.buildingCode.toUpperCase() === term),
      )
      .sort((a, b) => a.buildingCode.localeCompare(b.buildingCode) || a.code.localeCompare(b.code));
    const current = Math.min(page, Math.max(1, Math.ceil(found.length / pageSize)));
    const start = (current - 1) * pageSize;
    return HttpResponse.json(
      AdminRoomListSchema.parse({
        items: found.slice(start, start + pageSize).map(adminRoom),
        total: found.length,
        page: current,
        pageSize,
      }),
    );
  }),
  http.patch('*/api/admin/rooms/:id', async ({ params, request }) => {
    const denied = adminOnly(request);
    if (denied) return denied;
    const room = rooms.find((item) => item.id === params.id);
    if (!room) return problem(404, 'Místnost nenalezena.');
    const parsed = AdminRoomUpdateSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return problem(400, 'Neplatné nastavení.');
    const before = adminRoom(room);
    const { archived, approvalOverride } = parsed.data;
    if (
      archived &&
      !before.archivedAt &&
      mockEvents.some((event) =>
        event.reservations.some(
          (reservation) =>
            reservation.roomId === room.id &&
            ['PENDING', 'CONFIRMED'].includes(reservation.status) &&
            Date.parse(reservation.endsAt) > Date.now(),
        ),
      )
    )
      return problem(409, 'Nejdřív přesuňte nebo zrušte aktivní rezervace místnosti.');
    const settings = {
      archivedAt:
        archived === undefined
          ? before.archivedAt
          : archived
            ? (before.archivedAt ?? new Date().toISOString())
            : null,
      approvalOverride: approvalOverride === undefined ? before.approvalOverride : approvalOverride,
    };
    roomSettings.set(room.id, settings);
    room.isActive = before.catalogActive && !settings.archivedAt;
    room.requiresApproval = settings.approvalOverride ?? originalRoomSettings.get(room.id)?.approval ?? false;
    return HttpResponse.json(adminRoom(room));
  }),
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
