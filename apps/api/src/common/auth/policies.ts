import type { AuthUser } from './decorators';

/** Business policies must also be checked in services, not only hidden in the UI. */
export function canOrganize(user: AuthUser): boolean {
  return ['ADMIN', 'ORGANIZER', 'SPACE_MANAGER'].includes(user.role);
}
export function canManageEvent(user: AuthUser, organizerId: string): boolean {
  return user.role === 'ADMIN' || (canOrganize(user) && user.id === organizerId);
}
export function canReadEvent(
  user: AuthUser,
  event: { organizerId: string; status: string; visibility: string },
  isParticipant = false,
): boolean {
  if (canManageEvent(user, event.organizerId)) return true;
  if (event.status === 'CANCELLED') return isParticipant;
  if (!['PUBLISHED', 'COMPLETED'].includes(event.status)) return false;
  return event.visibility === 'PUBLIC' || user.role === 'SPACE_MANAGER' || isParticipant;
}
