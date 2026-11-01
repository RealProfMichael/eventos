import { http, HttpResponse } from 'msw';
import {
  AvailabilityResponseSchema,
  AvailabilitySearchSchema,
  ConflictCheckResultSchema,
  ConflictCheckSchema,
  compareAvailability,
  evaluateConflicts,
  matchesAvailability,
  rankAvailability,
} from '@eventos/shared';
import { mockUser, rooms } from './data';
import { unauthorized } from './auth';
import { mockOccupancy } from './occupancy';
import { mockReservationEvents, mockReservations } from './reservation-data';
const invalid = () =>
  HttpResponse.json(
    { statusCode: 400, message: 'Neplatné zadání vyhledávání nebo intervalu.' },
    { status: 400 },
  );
export const availabilityHandlers = [
  http.post('*/api/availability/search', async ({ request }) => {
    if (!mockUser(request)) return unauthorized();
    const parsed = AvailabilitySearchSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return invalid();
    const query = parsed.data,
      candidates = rooms.filter((room) => matchesAvailability(room, query));
    let verifiedRooms = 0;
    const items = [];
    for (const room of candidates) {
      const occupancy = mockOccupancy(room.id, query.windowStart, query.windowEnd);
      if (occupancy.coverage.verified) verifiedRooms++;
      const result = rankAvailability(room, occupancy.coverage, occupancy.items, query);
      if (result) items.push(result);
    }
    items.sort(compareAvailability);
    return HttpResponse.json(
      AvailabilityResponseSchema.parse({
        items: items.slice(0, query.limit),
        summary: {
          matchingRooms: candidates.length,
          verifiedRooms,
          unverifiedRooms: candidates.length - verifiedRooms,
          availableRooms: items.length,
        },
      }),
      { status: 200 },
    );
  }),
  http.post('*/api/availability/check', async ({ request }) => {
    const user = mockUser(request);
    if (!user) return unauthorized();
    const parsed = ConflictCheckSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return invalid();
    if (parsed.data.ignoreReservationId) {
      const reservation = mockReservations.find((row) => row.id === parsed.data.ignoreReservationId);
      const event = mockReservationEvents.find((row) => row.id === reservation?.eventId);
      const allowed =
        event &&
        (user.role === 'ADMIN' ||
          (['ORGANIZER', 'SPACE_MANAGER'].includes(user.role) && event.organizerId === user.id));
      if (!reservation || !allowed)
        return HttpResponse.json(
          { statusCode: 404, message: 'Rezervace pro změnu nenalezena.' },
          { status: 404 },
        );
    }
    const room = rooms.find((item) => item.id === parsed.data.roomId);
    if (!room)
      return HttpResponse.json({ statusCode: 404, message: 'Místnost nenalezena.' }, { status: 404 });
    const occupancy = mockOccupancy(
      room.id,
      parsed.data.startsAt,
      parsed.data.endsAt,
      parsed.data.ignoreReservationId,
    );
    return HttpResponse.json(
      ConflictCheckResultSchema.parse(
        evaluateConflicts(room, occupancy.coverage, occupancy.items, parsed.data),
      ),
      { status: 200 },
    );
  }),
];
