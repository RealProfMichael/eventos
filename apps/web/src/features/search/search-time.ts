import {
  AvailabilitySearchSchema,
  RoomSelectionSchema,
  parsePragueInput,
  toPragueInput,
  type AvailabilitySearch,
  type FreeSlot,
  type RoomSelection,
} from '@eventos/shared';

export function addCalendarDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function defaultSearchWindow() {
  const date = addCalendarDays(toPragueInput(new Date()).slice(0, 10), 1);
  return { from: `${date}T13:00`, to: `${date}T16:00` };
}
export function weekOf(date: string): string {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay() || 7;
  return addCalendarDays(date, 1 - weekday);
}
export function weekRange(date: string) {
  const monday = weekOf(date);
  return {
    from: parsePragueInput(`${monday}T00:00`),
    to: parsePragueInput(`${addCalendarDays(monday, 7)}T00:00`),
  };
}
export function searchFromForm(form: FormData): AvailabilitySearch {
  const from = parsePragueInput(String(form.get('from') ?? '')),
    to = parsePragueInput(String(form.get('to') ?? ''));
  const capacity = Number(form.get('capacity')),
    durationText = String(form.get('duration') ?? '');
  if (!Number.isInteger(capacity) || capacity < 1)
    throw new Error('Počet účastníků musí být kladné celé číslo.');
  const duration = durationText ? Number(durationText) : undefined;
  if (duration !== undefined && (!Number.isInteger(duration) || duration < 15))
    throw new Error('Délka musí být alespoň 15 celých minut.');
  const building = String(form.get('building') ?? '');
  const parsed = AvailabilitySearchSchema.safeParse({
    windowStart: from,
    windowEnd: to,
    minCapacity: capacity,
    durationMinutes: duration,
    buildingCodes: building ? [building] : undefined,
    features: String(form.get('features') ?? '')
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean),
    roomType: String(form.get('type') ?? '') || undefined,
    limit: 10,
  });
  if (!parsed.success) throw new Error(parsed.error.issues[0].message);
  return parsed.data;
}
export function selectionForGap(
  roomId: string,
  query: AvailabilitySearch,
  gap: FreeSlot,
  startInput: string,
): RoomSelection {
  const startsAt = parsePragueInput(startInput);
  const duration =
    query.durationMinutes ?? (Date.parse(query.windowEnd) - Date.parse(query.windowStart)) / 60_000;
  const endsAt = new Date(Date.parse(startsAt) + duration * 60_000).toISOString();
  if (Date.parse(startsAt) < Date.parse(gap.startsAt) || Date.parse(endsAt) > Date.parse(gap.endsAt))
    throw new Error('Vybraný interval se nevejde do tohoto volného úseku.');
  return RoomSelectionSchema.parse({ roomId, startsAt, endsAt, expectedAttendees: query.minCapacity });
}
