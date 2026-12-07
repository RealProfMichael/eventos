import type {
  AvailabilitySearch,
  AvailabilityResult,
  ConflictCheck,
  ConflictCheckResult,
} from './schemas/availability';
import type { Room, OccupancyItem, ScheduleCoverage } from './schemas/catalog';
import { freeGaps, intervalsOverlap } from './time';
import { parsePragueInput, toPragueInput } from './prague-time';

export interface ScheduleMetadata {
  validFrom?: Date | null;
  validTo?: Date | null;
  scheduleSource: string | null;
  scheduleSyncedAt: Date | null;
  scheduleCoveredFrom: Date | null;
  scheduleCoveredTo: Date | null;
}
/** Empty occupancy proves freedom only inside a complete, fresh imported period. */
export function scheduleCoverage(
  room: ScheduleMetadata,
  from: Date,
  to: Date,
  now = new Date(),
): ScheduleCoverage {
  const source =
    room.scheduleSource === 'LIVE' || room.scheduleSource === 'FIXTURE' ? room.scheduleSource : null;
  const age = room.scheduleSyncedAt ? now.getTime() - room.scheduleSyncedAt.getTime() : Infinity;
  const fresh = source === 'FIXTURE' || (source === 'LIVE' && age >= 0 && age <= 86_400_000);
  // A fresh schedule cannot establish availability outside the room's operating period.
  let coveredFrom =
    room.scheduleCoveredFrom && room.validFrom && room.validFrom > room.scheduleCoveredFrom
      ? room.validFrom
      : room.scheduleCoveredFrom;
  let coveredTo =
    room.scheduleCoveredTo && room.validTo && room.validTo < room.scheduleCoveredTo
      ? room.validTo
      : room.scheduleCoveredTo;
  if (coveredFrom && coveredTo && coveredFrom >= coveredTo) {
    coveredFrom = null;
    coveredTo = null;
  }
  return {
    verified:
      !!source &&
      !!room.scheduleSyncedAt &&
      !!coveredFrom &&
      !!coveredTo &&
      coveredFrom <= from &&
      coveredTo >= to &&
      from < to &&
      fresh,
    source,
    syncedAt: room.scheduleSyncedAt?.toISOString() ?? null,
    coveredFrom: coveredFrom?.toISOString() ?? null,
    coveredTo: coveredTo?.toISOString() ?? null,
  };
}
const conflictMessages = {
  SCHEDULE: 'Termín koliduje s rozvrhem STAG.',
  RESERVATION: 'Termín koliduje s aktivní rezervací.',
  BLOCK: 'Místnost je v tomto termínu blokovaná.',
};
/** Input occupancy must already be redacted and any ignored reservation authorized by the API. */
export function evaluateConflicts(
  room: Pick<Room, 'capacity' | 'isActive'>,
  coverage: ScheduleCoverage,
  items: OccupancyItem[],
  input: ConflictCheck,
): ConflictCheckResult {
  const conflicts: ConflictCheckResult['conflicts'] = [];
  if (!room.isActive) conflicts.push({ kind: 'INACTIVE_ROOM', message: 'Místnost není aktivní.' });
  if (input.expectedAttendees !== undefined && input.expectedAttendees > room.capacity)
    conflicts.push({
      kind: 'CAPACITY',
      message: `Kapacita místnosti je ${room.capacity}, požadováno je ${input.expectedAttendees}.`,
    });
  if (!coverage.verified)
    conflicts.push({
      kind: 'UNVERIFIED_SCHEDULE',
      message: 'Pro celý požadovaný interval nemáme ověřený aktuální rozvrh. Dostupnost nelze potvrdit.',
    });
  for (const item of items) {
    if (
      intervalsOverlap(
        { start: new Date(input.startsAt), end: new Date(input.endsAt) },
        { start: new Date(item.startsAt), end: new Date(item.endsAt) },
      )
    )
      conflicts.push({
        kind: item.kind,
        message: conflictMessages[item.kind],
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        refId: item.refId,
      });
  }
  return { ok: conflicts.length === 0, conflicts };
}
export function matchesAvailability(room: Room, input: AvailabilitySearch): boolean {
  return (
    room.isActive &&
    room.capacity >= input.minCapacity &&
    (!input.buildingCodes?.length || input.buildingCodes.includes(room.buildingCode)) &&
    (!input.features?.length || input.features.every((feature) => room.features.includes(feature))) &&
    (!input.roomType || input.roomType.toLowerCase() === room.type.toLowerCase())
  );
}
/** Hard filters first; score prefers a fitting capacity and the earliest possible start. */
export function rankAvailability(
  room: Room,
  coverage: ScheduleCoverage,
  occupancy: OccupancyItem[],
  input: AvailabilitySearch,
): AvailabilityResult | undefined {
  if (!coverage.verified || !matchesAvailability(room, input)) return;
  const start = new Date(input.windowStart),
    end = new Date(input.windowEnd);
  const duration = input.durationMinutes ?? (end.getTime() - start.getTime()) / 60_000;
  const relevant = occupancy.filter((item) =>
    intervalsOverlap({ start, end }, { start: new Date(item.startsAt), end: new Date(item.endsAt) }),
  );
  const gaps = freeGaps(
    { start, end },
    relevant.map((item) => ({ start: new Date(item.startsAt), end: new Date(item.endsAt) })),
    duration,
  );
  if (!gaps.length) return;
  const slack = Math.max(1, end.getTime() - start.getTime() - duration * 60_000);
  const delay = Math.min(1, (gaps[0].start.getTime() - start.getTime()) / slack);
  return {
    room,
    coverage,
    occupancy: relevant,
    freeSlots: gaps.map((gap) => ({ startsAt: gap.start.toISOString(), endsAt: gap.end.toISOString() })),
    score: Math.round((75 * input.minCapacity) / room.capacity + 25 * (1 - delay)),
    reasons: [
      `Kapacita ${room.capacity} pro ${input.minCapacity} účastníků.`,
      `Volno alespoň ${duration} minut.`,
      ...(input.buildingCodes?.length ? [`Požadovaná budova ${room.buildingCode}.`] : []),
      ...(input.features?.length ? [`Vybavení: ${input.features.join(', ')}.`] : []),
      coverage.source === 'LIVE'
        ? 'Aktuální živý rozvrh STAG.'
        : 'Uložený testovací rozvrh; nejde o živý stav UHK.',
      ...(room.requiresApproval ? ['Rezervace vyžaduje schválení správce.'] : []),
    ],
  };
}
export function compareAvailability(a: AvailabilityResult, b: AvailabilityResult): number {
  return (
    b.score - a.score ||
    a.room.capacity - b.room.capacity ||
    a.freeSlots[0].startsAt.localeCompare(b.freeSlots[0].startsAt) ||
    a.room.buildingCode.localeCompare(b.room.buildingCode) ||
    a.room.code.localeCompare(b.room.code) ||
    a.room.id.localeCompare(b.room.id)
  );
}

/** Offer the same local start over the next week, even across daylight-saving changes. */
export function alternateReservationTimes(current: { startsAt: string; endsAt: string }, now = Date.now()) {
  const start = Date.parse(current.startsAt);
  const duration = Date.parse(current.endsAt) - start;
  const local = toPragueInput(current.startsAt, true);
  const day = new Date(`${local.slice(0, 10)}T12:00:00Z`);
  const windows = [];
  for (let offset = 1; offset <= 7; offset++) {
    day.setUTCDate(day.getUTCDate() + 1);
    let nextStart: number;
    try {
      nextStart = Date.parse(parsePragueInput(`${day.toISOString().slice(0, 10)}${local.slice(10)}`));
    } catch {
      continue; // A nonexistent or ambiguous wall-clock time must never be proposed.
    }
    if (nextStart > now)
      windows.push({
        startsAt: new Date(nextStart).toISOString(),
        endsAt: new Date(nextStart + duration).toISOString(),
      });
  }
  return windows;
}
