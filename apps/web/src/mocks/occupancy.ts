import { parsePragueInput, toPragueInput, scheduleCoverage, type OccupancyResponse } from '@eventos/shared';
import { mockEvents, mockEventRoomBlocks } from './event-data';

/** Illustrative offline data for standalone UI work; deliberately only two rooms are covered. */
export function mockOccupancy(
  roomId: string,
  from: string,
  to: string,
  ignoreReservationId?: string,
): OccupancyResponse {
  const covered = roomId === 'r2' || roomId === 'r3';
  const metadata = {
    scheduleSource: covered ? 'FIXTURE' : null,
    scheduleSyncedAt: covered ? new Date('2026-10-07T16:00:00Z') : null,
    scheduleCoveredFrom: covered ? new Date('2026-09-01T00:00:00Z') : null,
    scheduleCoveredTo: covered ? new Date('2027-02-01T00:00:00Z') : null,
  };
  const coverage = scheduleCoverage(metadata, new Date(from), new Date(to));
  const items: OccupancyResponse['items'] = [
    ...mockEvents.flatMap((event) =>
      event.reservations
        .filter(
          (item) =>
            item.roomId === roomId &&
            item.id !== ignoreReservationId &&
            (item.status === 'PENDING' || item.status === 'CONFIRMED') &&
            Date.parse(item.startsAt) < Date.parse(to) &&
            Date.parse(item.endsAt) > Date.parse(from),
        )
        .map((item) => ({
          kind: 'RESERVATION' as const,
          reservationStatus: item.status === 'PENDING' ? ('PENDING' as const) : ('CONFIRMED' as const),
          title: 'Obsazeno',
          startsAt: item.startsAt,
          endsAt: item.endsAt,
          refId: item.id,
        })),
    ),
    ...mockEventRoomBlocks
      .filter(
        (item) =>
          item.roomId === roomId &&
          Date.parse(item.startsAt) < Date.parse(to) &&
          Date.parse(item.endsAt) > Date.parse(from),
      )
      .map((item) => ({
        kind: 'BLOCK' as const,
        title: 'Blokace',
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        refId: item.id,
      })),
  ];
  if (!covered) return { coverage, items };
  const first = new Date(Math.max(Date.parse(from) - 86_400_000, Date.parse('2026-09-01T00:00:00Z')));
  const last = Math.min(Date.parse(to) + 86_400_000, Date.parse('2027-02-01T00:00:00Z'));
  for (let stamp = first.getTime(); stamp < last; stamp += 86_400_000) {
    const day = new Date(stamp),
      date = toPragueInput(day).slice(0, 10);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const startsAt = parsePragueInput(`${date}T${roomId === 'r3' ? '13:00' : '15:00'}`),
      endsAt = parsePragueInput(`${date}T${roomId === 'r3' ? '14:00' : '16:00'}`);
    if (Date.parse(startsAt) < Date.parse(to) && Date.parse(endsAt) > Date.parse(from))
      items.push({
        kind: 'SCHEDULE',
        title: 'Ukázková výuka (mock)',
        startsAt,
        endsAt,
        refId: `mock-${roomId}-${date}`,
      });
  }
  return { coverage, items };
}
