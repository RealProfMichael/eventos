import { useMutation, useQueryClient } from '@tanstack/react-query';
import { formatPrague } from '@eventos/shared';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card, PageHeader } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth';
import { notificationsApi, useNotificationInbox } from '@/lib/notifications';

export function NotificationsPage() {
  const { user } = useAuth();
  const inbox = useNotificationInbox(user?.id);
  const client = useQueryClient();
  const read = useMutation({
    mutationFn: async ({ id }: { id?: string }) => {
      if (id) await notificationsApi.markRead(id);
      else await notificationsApi.markAllRead();
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['notifications', user?.id] }),
        client.invalidateQueries({ queryKey: ['dashboard'] }),
      ]),
  });
  const unread = inbox.data?.some((item) => !item.readAt);
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader title="Notifikace" />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          disabled={inbox.isFetching || read.isPending}
          onClick={() => void inbox.refetch()}
        >
          Obnovit notifikace
        </Button>
        {unread && (
          <Button variant="outline" disabled={read.isPending} onClick={() => read.mutate({})}>
            Označit vše jako přečtené
          </Button>
        )}
      </div>
      {inbox.isPending && <LoadingState label="Načítám notifikace…" />}
      {inbox.isError && <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />}
      {read.isError && (
        <p role="alert" className="text-sm text-rose-800">
          {read.error.message}
        </p>
      )}
      {inbox.data?.length === 0 && <EmptyState title="Zatím nemáte žádné notifikace" />}
      <ul className="space-y-3">
        {inbox.data?.map((item) => (
          <li key={item.id}>
            <Card>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="break-words font-semibold">{item.title}</h2>
                {!item.readAt && <Badge>Nové</Badge>}
              </div>
              <p className="mt-1 text-xs text-slate-600">{formatPrague(item.createdAt)}</p>
              <p className="mt-2 whitespace-pre-wrap break-words">{item.body}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                {item.link && /^\/events\/[\w-]+$/.test(item.link) && (
                  <Link className="text-sm text-brand-700 underline" to={item.link}>
                    Otevřít akci
                  </Link>
                )}
                {!item.readAt && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={read.isPending}
                    onClick={() => read.mutate({ id: item.id })}
                  >
                    Označit jako přečtené
                  </Button>
                )}
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
