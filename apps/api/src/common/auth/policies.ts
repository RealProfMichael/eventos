import type { Event } from '@eventos/shared';
import type { AuthUser } from './decorators';

/**
 * Authorization only: services must also validate state, time, capacity and conflicts.
 * Use the current actor from JwtAuthGuard and ownership loaded from the database.
 * See docs/RBAC.md. These checks apply equally to REST and confirmed AI actions.
 */
export function canOrganize(user: AuthUser): boolean {
  return ['ADMIN', 'ORGANIZER', 'SPACE_MANAGER'].includes(user.role);
}
export function canManageEvent(user: AuthUser, organizerId: string): boolean {
  return user.role === 'ADMIN' || (canOrganize(user) && user.id === organizerId);
}

/** Approve/reject reservations, including foreign events; grants no event editing rights. */
export function canDecideReservation(user: AuthUser): boolean {
  return user.role === 'ADMIN' || user.role === 'SPACE_MANAGER';
}

/** Create/delete operational room blocks; event ownership does not grant this permission. */
export function canManageRoomBlocks(user: AuthUser): boolean {
  return user.role === 'ADMIN' || user.role === 'SPACE_MANAGER';
}

/** Full participant lists and detailed event history are restricted to owner/admin. */
export function canReadEventParticipants(user: AuthUser, organizerId: string): boolean {
  return user.role === 'ADMIN' || user.id === organizerId;
}

export function canReadEvent(
  user: AuthUser,
  event: Pick<Event, 'organizerId' | 'status' | 'visibility' | 'audienceGroupId'>,
  isParticipant = false,
): boolean {
  // Losing the organizer role removes writes, but not access to one's own event/history.
  if (user.role === 'ADMIN' || user.id === event.organizerId) return true;
  if (event.audienceGroupId)
    return (
      !!user.groupIds?.includes(event.audienceGroupId) &&
      (['PUBLISHED', 'COMPLETED'].includes(event.status) || (event.status === 'CANCELLED' && isParticipant))
    );
  if (event.status === 'CANCELLED') return isParticipant;
  if (!['PUBLISHED', 'COMPLETED'].includes(event.status)) return false;
  return event.visibility === 'PUBLIC' || user.role === 'SPACE_MANAGER' || isParticipant;
}
