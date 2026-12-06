import { formatPrague } from '@eventos/shared';
import { ArrowRight, Check, CheckCheck } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, PageHeader } from '@/components/ui/primitives';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { useNotifications, useReadNotifications } from './useNotifications';

export function NotificationsPage() {
  const { user } = useAuth();
  return user ? <NotificationInbox key={user.id} userId={user.id} /> : null;
}

function NotificationInbox({ userId }: { userId: string }) {
  const notifications = useNotifications(userId);
  const read = useReadNotifications(userId);
  const messages = notifications.data;
  const unread = messages?.some((item) => item.readAt === null);

  return (
    <div className="max-w-3xl">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
        <PageHeader title="Notifikace" />
        {unread && (
          <Button
            type="button"
            variant="outline"
            className="mb-4"
            disabled={read.isPending}
            onClick={() => read.mutate(null)}
          >
            <CheckCheck aria-hidden="true" className="h-4 w-4" />
            Označit vše jako přečtené
          </Button>
        )}
      </div>
      {notifications.isPending && <LoadingState label="Načítám notifikace…" />}
      {notifications.isError && (
        <ErrorState error={notifications.error} onRetry={() => void notifications.refetch()} />
      )}
      {read.isError && (
        <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-red-800">
          Notifikace se nepodařilo označit jako přečtené. Zkuste to znovu.
        </p>
      )}
      {messages?.length === 0 && !notifications.isError && <EmptyState title="Žádné zprávy" />}
      {!!messages?.length && (
        <ul className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {messages.map((item) => {
            const isUnread = item.readAt === null;
            const eventLink = item.link && /^\/events\/[\w-]+$/.test(item.link) ? item.link : null;

            return (
              <li
                key={item.id}
                className={cn(
                  'border-b border-slate-200 px-4 py-4 last:border-b-0 sm:px-5',
                  isUnread && 'bg-brand-50/40',
                )}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 className={cn('min-w-0 wrap-anywhere', isUnread ? 'font-semibold' : 'font-medium')}>
                    {item.title}
                  </h2>
                  <time dateTime={item.createdAt} className="text-sm text-slate-600">
                    {formatPrague(item.createdAt)}
                  </time>
                </div>
                <p className="mt-1 text-sm wrap-anywhere whitespace-pre-wrap text-slate-700">{item.body}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                  {isUnread ? (
                    <>
                      <Badge className="bg-brand-100 text-brand-800">Nepřečteno</Badge>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={read.isPending}
                        onClick={() => read.mutate(item.id)}
                      >
                        <Check aria-hidden="true" className="h-4 w-4" />
                        Označit jako přečtené
                      </Button>
                    </>
                  ) : (
                    <Badge>Přečteno</Badge>
                  )}
                  {eventLink && (
                    <Link
                      to={eventLink}
                      className="inline-flex min-h-8 items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
                    >
                      Otevřít akci <ArrowRight aria-hidden="true" className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
