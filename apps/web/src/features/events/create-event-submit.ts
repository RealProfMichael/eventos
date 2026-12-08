import {
  ConflictCheckResultSchema,
  CreateEventSchema,
  CreateReservationSchema,
  EventSchema,
  ReservationSchema,
  type CreateEvent,
  type Event as CatalogEvent,
  type Reservation,
} from '@eventos/shared';
import { api, ApiError } from '@/lib/api';

export class UncertainEventError extends Error {
  constructor() {
    super('Server nepotvrdil vytvoření konceptu. Před dalším pokusem ověřte své uložené akce.');
  }
}

export function conflictDetails(problem: unknown) {
  const parsed = ConflictCheckResultSchema.safeParse(
    problem instanceof ApiError ? problem.details : undefined,
  );
  return parsed.success ? parsed.data : null;
}

/** Two existing REST writes, with a retained draft and reconciliation after a lost reservation response. */
export async function completeEvent(options: {
  details: CreateEvent;
  selection: { roomId: string; startsAt: string; endsAt: string };
  saved: CatalogEvent | null;
  assertActive: () => void;
  recheck: () => Promise<boolean>;
  progress: (message: string) => void;
  onSaved: (event: CatalogEvent) => void;
}): Promise<Reservation | null> {
  const { assertActive, progress, onSaved, selection } = options;
  const details = CreateEventSchema.parse(options.details);
  let saved = options.saved;
  assertActive();
  if (saved) {
    progress('Ověřuji uložený koncept…');
    const existing = ReservationSchema.array().parse(await api.get('/reservations', { eventId: saved.id }));
    assertActive();
    const active = existing.find((item) => item.status === 'PENDING' || item.status === 'CONFIRMED');
    if (active) {
      if (
        active.roomId !== selection.roomId ||
        Date.parse(active.startsAt) !== Date.parse(selection.startsAt) ||
        Date.parse(active.endsAt) !== Date.parse(selection.endsAt)
      )
        throw new Error('Koncept již má jinou aktivní rezervaci. Zkontrolujte jeho detail.');
      if (
        saved.title !== details.title ||
        (saved.description ?? '') !== (details.description ?? '') ||
        saved.visibility !== details.visibility ||
        (saved.audienceGroupId ?? null) !== (details.audienceGroupId ?? null) ||
        saved.expectedAttendees !== details.expectedAttendees ||
        (saved.capacityLimit ?? undefined) !== details.capacityLimit
      )
        throw new Error(
          'Rezervace je uložená, ale detaily formuláře se změnily. Upravte uloženou akci v jejím detailu.',
        );
      return active;
    }
  }
  if (!(await options.recheck())) return null;
  assertActive();
  if (!saved) {
    progress('Ukládám koncept akce…');
    try {
      saved = EventSchema.parse(await api.post('/events', details));
    } catch (problem) {
      // No idempotency key exists for POST /events; a missing/invalid response is not a safe retry.
      if (
        !(problem instanceof ApiError) ||
        (problem.status >= 200 && problem.status < 300) ||
        problem.status >= 500
      )
        throw new UncertainEventError();
      throw problem;
    }
    onSaved(saved);
  } else {
    progress('Ukládám změny konceptu…');
    saved = EventSchema.parse(await api.patch(`/events/${saved.id}`, details));
    onSaved(saved);
  }
  assertActive();
  progress('Vytvářím rezervaci…');
  return ReservationSchema.parse(
    await api.post('/reservations', CreateReservationSchema.parse({ eventId: saved.id, ...selection })),
  );
}
