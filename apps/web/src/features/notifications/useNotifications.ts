import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notificationsApi } from '@/lib/notifications';

const notificationsKey = (userId: string) => ['notifications', userId] as const;

export function useNotifications(userId: string, refresh = false) {
  return useQuery({
    queryKey: notificationsKey(userId),
    queryFn: notificationsApi.list,
    refetchInterval: refresh ? 30_000 : false,
    refetchOnWindowFocus: true,
  });
}

export function useReadNotifications(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string | null) => {
      if (id === null) await notificationsApi.markAllRead();
      else await notificationsApi.markRead(id);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationsKey(userId) }),
  });
}
