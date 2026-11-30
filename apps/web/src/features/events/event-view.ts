import {
  ApiContracts,
  EventQuerySchema,
  type EventStatus,
  type EventVisibility,
  type RegistrationStatus,
  type ReservationStatus,
} from '@eventos/shared';

export const eventLabels: Record<EventStatus, string> = {
  DRAFT: 'Koncept',
  PUBLISHED: 'Zveřejněná',
  CANCELLED: 'Zrušená',
  COMPLETED: 'Dokončená',
};
export const visibilityLabels: Record<EventVisibility, string> = {
  PUBLIC: 'Pro všechny přihlášené',
  INTERNAL: 'Omezená viditelnost',
};
export const reservationLabels: Record<ReservationStatus, string> = {
  PENDING: 'Čeká na schválení',
  CONFIRMED: 'Potvrzená',
  REJECTED: 'Zamítnutá',
  CANCELLED: 'Zrušená',
};
export const registrationLabels: Record<RegistrationStatus, string> = {
  REGISTERED: 'Jste přihlášeni',
  WAITLISTED: 'Jste na čekací listině',
  CANCELLED: 'Přihláška je zrušená',
  ATTENDED: 'Účast je potvrzená',
};
export function eventQuery(params: URLSearchParams) {
  return EventQuerySchema.safeParse({
    page: params.get('page') ?? 1,
    pageSize: 20,
    q: params.get('q')?.trim() || undefined,
    status: params.get('status') || undefined,
    mine: params.get('mine') ?? undefined,
  });
}
/** Existing contracts mark unfinished endpoints. Do not offer writes to B-14 stubs. */
export const registrationWritesAvailable = [
  ['post', '/events/{eventId}/registrations'],
  ['delete', '/events/{eventId}/registrations/me'],
].every(([method, path]) =>
  ApiContracts.some((c) => c.method === method && c.path === path && !c.workPackage),
);
