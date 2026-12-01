import { RoleLabels } from '@eventos/shared';
import { Bell, Bot, CalendarCheck2, KeyRound, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { AiChatPanel } from '@/features/ai-chat/AiChatPanel';
import { useAuth } from '@/lib/auth';
import { useNotificationInbox } from '@/lib/notifications';
import { cn } from '@/lib/utils';
import { navItems, pageTitle } from './navigation';

export function AppLayout() {
  const { user, loading, notice, logout, hasRole } = useAuth();
  const location = useLocation();
  const inbox = useNotificationInbox(user?.id);
  const unread = inbox.data?.filter((item) => !item.readAt).length ?? 0;
  const [chatOpen, setChatOpen] = useState(false);
  useEffect(() => {
    document.title = pageTitle(location.pathname);
    return () => {
      document.title = 'EventOS';
    };
  }, [location.pathname]);

  function closeChat() {
    setChatOpen(false);
    requestAnimationFrame(() => document.getElementById('ai-chat-launcher')?.focus());
  }

  if (loading)
    return (
      <div className="grid h-full place-items-center">
        <LoadingState />
      </div>
    );
  if (!user) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={notice ? { from, reason: notice } : { from }} />;
  }

  return (
    <div className="flex h-full">
      <a
        href="#obsah"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Přeskočit na obsah
      </a>
      <aside className="flex w-16 shrink-0 flex-col border-r border-slate-200 bg-white md:w-64">
        <div className="flex items-center justify-center gap-2 px-2 py-5 text-lg font-semibold md:justify-start md:px-5">
          <CalendarCheck2 className="h-6 w-6 text-brand-600" />{' '}
          <span className="hidden md:inline">EventOS</span>
        </div>
        <nav aria-label="Hlavní navigace" className="flex-1 space-y-1 px-3">
          {navItems
            .filter((item) => !item.roles || hasRole(...item.roles))
            .map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                aria-label={label}
                title={label}
                end={to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100',
                    isActive && 'bg-brand-50 text-brand-700',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" /> <span className="hidden md:inline">{label}</span>
              </NavLink>
            ))}
        </nav>
        <div className="border-t border-slate-200 p-2 text-sm md:p-4">
          <div className="hidden font-medium md:block">{user.name}</div>
          <div className="hidden text-slate-500 md:block">{RoleLabels[user.role]}</div>
          <NavLink
            to="/account/password"
            className="mt-2 flex items-center justify-center gap-2 rounded-md p-2 text-sm text-slate-600 hover:bg-slate-100 md:justify-start"
            aria-label="Změnit heslo"
            title="Změnit heslo"
          >
            <KeyRound className="h-4 w-4" />
            <span className="hidden md:inline">Změnit heslo</span>
          </NavLink>
          <Button variant="ghost" size="sm" className="mt-2 md:-ml-3" onClick={logout} aria-label="Odhlásit">
            <LogOut className="h-4 w-4" /> <span className="hidden md:inline">Odhlásit</span>
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-end gap-2 border-b border-slate-200 bg-white px-4 md:px-8">
          <Button
            id="ai-chat-launcher"
            aria-expanded={chatOpen}
            variant="outline"
            size="sm"
            onClick={() => {
              if (chatOpen) closeChat();
              else setChatOpen(true);
            }}
          >
            <Bot className="h-4 w-4" /> AI asistent
          </Button>
          <NavLink
            to="/notifications"
            aria-label={unread ? `Notifikace, nepřečtené: ${unread}` : 'Notifikace'}
            title="Notifikace"
            className="relative grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 rounded-full bg-brand-700 px-1.5 text-xs text-white"
              >
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </NavLink>
        </header>
        <main id="obsah" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto p-4 md:p-8">
          <Outlet />
        </main>
      </div>

      {chatOpen && <AiChatPanel onClose={closeChat} />}
    </div>
  );
}
