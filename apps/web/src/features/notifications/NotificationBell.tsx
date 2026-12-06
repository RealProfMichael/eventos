import { Bell } from 'lucide-react';
import { NavLink } from 'react-router';
import { useNotifications } from './useNotifications';

export function NotificationBell({ userId }: { userId: string }) {
  const { data } = useNotifications(userId, true);
  const unread = data?.filter((item) => item.readAt === null).length ?? 0;
  const label = unread ? `Notifikace, nepřečtené zprávy: ${unread}` : 'Notifikace';

  return (
    <NavLink
      to="/notifications"
      aria-label={label}
      title={label}
      className="relative grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
    >
      <Bell aria-hidden="true" className="h-5 w-5" />
      {unread > 0 && (
        <span
          aria-hidden="true"
          className="absolute -end-1 -top-1 min-w-5 rounded-full bg-brand-600 px-1 text-center text-xs leading-5 font-semibold text-white"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </NavLink>
  );
}
