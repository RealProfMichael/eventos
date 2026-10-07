import { describe, expect, it } from 'vitest';
import { canManageEvent, canReadEvent } from './policies';
const user = { id: 'a', email: 'a@example.test', name: 'A', role: 'ORGANIZER' as const };
describe('object policies', () => {
  it('denies an organizer access to foreign drafts and edits', () => {
    expect(canManageEvent(user, 'b')).toBe(false);
    expect(canReadEvent(user, { organizerId: 'b', status: 'DRAFT', visibility: 'PUBLIC' })).toBe(false);
  });
  it('does not give space managers ownership of foreign events', () => {
    expect(canManageEvent({ ...user, role: 'SPACE_MANAGER' }, 'b')).toBe(false);
  });
  it('keeps internal events private except for participants and managers', () => {
    const event = { organizerId: 'b', status: 'PUBLISHED', visibility: 'INTERNAL' };
    expect(canReadEvent(user, event)).toBe(false);
    expect(canReadEvent(user, event, true)).toBe(true);
    expect(canReadEvent({ ...user, role: 'ADMIN' }, event)).toBe(true);
  });
});
