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
import { mockEvents } from './event-data';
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
    const actor = mockUser(request);
    if (!actor) return unauthorized();
    const parsed = ConflictCheckSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) return invalid();
    const ignored = parsed.data.ignoreReservationId;
    const owner = ignored
      ? mockEvents.find((event) => event.reservations.some((item) => item.id === ignored))
      : undefined;
    if (
      ignored &&
      (!owner ||
        (actor.role !== 'ADMIN' &&
          !(actor.id === owner.organizerId && ['ORGANIZER', 'SPACE_MANAGER'].includes(actor.role))))
    )
      return HttpResponse.json(
        { statusCode: 404, message: 'Rezervace pro změnu nenalezena.' },
        { status: 404 },
      );
    const room = rooms.find((item) => item.id === parsed.data.roomId);
    if (!room)
      return HttpResponse.json({ statusCode: 404, message: 'Místnost nenalezena.' }, { status: 404 });
    const occupancy = mockOccupancy(room.id, parsed.data.startsAt, parsed.data.endsAt);
    return HttpResponse.json(
      ConflictCheckResultSchema.parse(
        evaluateConflicts(
          room,
          occupancy.coverage,
          occupancy.items.filter((item) => item.refId !== ignored),
          parsed.data,
        ),
      ),
      { status: 200 },
    );
  }),
];
