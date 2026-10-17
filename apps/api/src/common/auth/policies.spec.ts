import { describe, expect, it } from 'vitest';
import { EventStatuses, EventVisibilities, type Event, type Role } from '@eventos/shared';
import type { AuthUser } from './decorators';
import {
  canDecideReservation,
  canManageEvent,
  canManageRoomBlocks,
  canOrganize,
  canReadEvent,
  canReadEventParticipants,
} from './policies';

const actor = (role: Role): AuthUser => ({ id: 'owner', email: 'a@example.test', name: 'A', role });

describe.each([
  { role: 'MEMBER', organize: false, spaces: false },
  { role: 'ORGANIZER', organize: true, spaces: false },
  { role: 'SPACE_MANAGER', organize: true, spaces: true },
  { role: 'ADMIN', organize: true, spaces: true },
] as const)('$role permissions', ({ role, organize, spaces }) => {
  const user = actor(role);

  it('checks creation rights and ownership separately', () => {
    expect(canOrganize(user)).toBe(organize);
    expect(canManageEvent(user, user.id)).toBe(organize);
    expect(canManageEvent(user, 'foreign-owner')).toBe(role === 'ADMIN');
  });

  it('limits reservation decisions and room blocks to manager/admin', () => {
    expect(canDecideReservation(user)).toBe(spaces);
    expect(canManageRoomBlocks(user)).toBe(spaces);
  });

  it('keeps participant lists and detailed history private', () => {
    expect(canReadEventParticipants(user, user.id)).toBe(true);
    expect(canReadEventParticipants(user, 'foreign-owner')).toBe(role === 'ADMIN');
  });

  it.each(EventStatuses)('preserves owner access to %s after a role change', (status) => {
    for (const visibility of EventVisibilities) {
      expect(canReadEvent(user, { organizerId: user.id, status, visibility })).toBe(true);
    }
  });

  it.each(EventVisibilities)('denies foreign %s drafts even to managers/participants', (visibility) => {
    const event = { organizerId: 'foreign-owner', status: 'DRAFT', visibility } as const;
    expect(canReadEvent(user, event)).toBe(role === 'ADMIN');
    expect(canReadEvent(user, event, true)).toBe(role === 'ADMIN');
  });

  it.each(EventVisibilities)('restricts cancelled %s events to owner/admin/participants', (visibility) => {
    const event = { organizerId: 'foreign-owner', status: 'CANCELLED', visibility } as const;
    expect(canReadEvent(user, event)).toBe(role === 'ADMIN');
    expect(canReadEvent(user, event, true)).toBe(true);
  });

  it.each(['PUBLISHED', 'COMPLETED'] as const)('checks %s visibility', (status) => {
    const event: Pick<Event, 'organizerId' | 'status' | 'visibility'> = {
      organizerId: 'foreign-owner',
      status,
      visibility: 'PUBLIC',
    };
    expect(canReadEvent(user, event)).toBe(true);
    event.visibility = 'INTERNAL';
    expect(canReadEvent(user, event)).toBe(spaces);
    expect(canReadEvent(user, event, true)).toBe(true);
    // Participation grants reading, never editing or access to the full participant list.
    expect(canManageEvent(user, event.organizerId)).toBe(role === 'ADMIN');
    expect(canReadEventParticipants(user, event.organizerId)).toBe(role === 'ADMIN');
  });
});
