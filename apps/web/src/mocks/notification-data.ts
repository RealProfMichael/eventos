import { NotificationSchema, type Notification } from '@eventos/shared';
import type { StoredEvent } from './event-data';
import { mockEvents } from './event-data';
import { users } from './data';

export const mockNotifications: (Notification & { userId: string; dedupeKey: string })[] = [];
export const mockNotificationRequests = new Map<string, { message: string; recipientCount: number }>();
export function saveMockNotifications(
  userIds: string[],
  key: string,
  type: string,
  title: string,
  body: string,
  eventId: string,
) {
  const event = mockEvents.find(({ id }) => id === eventId);
  for (const userId of new Set(userIds)) {
    if (
      event?.audienceGroupId &&
      userId !== event.organizerId &&
      !users.find((user) => user.id === userId)?.groupIds?.includes(event.audienceGroupId)
    )
      continue;
    if (mockNotifications.some((row) => row.userId === userId && row.dedupeKey === key)) continue;
    mockNotifications.push({
      ...NotificationSchema.parse({
        id: crypto.randomUUID(),
        type,
        title,
        body,
        link: `/events/${eventId}`,
        readAt: null,
        createdAt: new Date().toISOString(),
      }),
      userId,
      dedupeKey: key,
    });
  }
}
export function mockDomainNotification(event: StoredEvent, type: string, title: string) {
  saveMockNotifications(
    [event.organizerId, ...event.registrations.filter((r) => r.status !== 'CANCELLED').map((r) => r.userId)],
    crypto.randomUUID(),
    type,
    title,
    `${title}: ${event.title}.`,
    event.id,
  );
}

export function mockRegistrationNotification(event: StoredEvent, userId: string, type: string) {
  const title = type === 'registration.cancelled' ? 'Přihláška zrušena' : 'Přihláška aktualizována';
  saveMockNotifications(
    [event.organizerId, userId],
    crypto.randomUUID(),
    type,
    title,
    `${title}: ${event.title}.`,
    event.id,
  );
}
