import {
  NotificationSchema,
  NotificationsReadAllResponseSchema,
  NotifyAttendeesSchema,
  NotifyAttendeesResponseSchema,
} from '@eventos/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export const notificationsApi = {
  list: async () => NotificationSchema.array().parse(await api.get<unknown>('/notifications')),
  markRead: async (id: string) =>
    NotificationSchema.parse(await api.post<unknown>(`/notifications/${encodeURIComponent(id)}/read`)),
  markAllRead: async () =>
    NotificationsReadAllResponseSchema.parse(await api.post<unknown>('/notifications/read-all')),
  notify: async (eventId: string, message: string, key?: string) => {
    const input = NotifyAttendeesSchema.parse({ eventId, message });
    return NotifyAttendeesResponseSchema.parse(
      await api.post<unknown>(
        `/events/${encodeURIComponent(input.eventId)}/notify`,
        { message: input.message },
        key === undefined ? undefined : { 'Idempotency-Key': key },
      ),
    );
  },
};

export function useNotificationInbox(account?: string) {
  return useQuery({
    queryKey: ['notifications', account],
    queryFn: notificationsApi.list,
    enabled: !!account,
    refetchInterval: 30_000,
    retry: false,
  });
}
