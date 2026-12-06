import { RoleLabels } from '@eventos/shared';
import { Bell, Bot, CalendarCheck2, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { AiChatPanel } from '@/features/ai-chat/AiChatPanel';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { navItems, pageTitle } from './navigation';

export function AppLayout() {
  const { user, loading, notice, logout, hasRole } = useAuth();
  const location = useLocation();
  const [chatOpen, setChatOpen] = useState(false);
  // Titulek záložky podle aktuální stránky (čtečky a historie prohlížeče).
  useEffect(() => {
    document.title = pageTitle(location.pathname);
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
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-600',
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
          <Button variant="ghost" size="sm" className="mt-2 md:-ml-3" onClick={logout} aria-label="Odhlásit">
            <LogOut className="h-4 w-4" /> <span className="hidden md:inline">Odhlásit</span>
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-end gap-2 border-b border-slate-200 bg-white px-4 md:px-8">
          {/* Zvonek je zatím jen odkaz; počet nepřečtených a stránku notifikací řeší WP-FE-22. */}
          <NavLink
            to="/notifications"
            aria-label="Notifikace"
            title="Notifikace"
            className="grid h-9 w-9 place-items-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-600"
          >
            <Bell className="h-5 w-5" />
          </NavLink>
        </header>
        <main
          id="obsah"
          tabIndex={-1}
          // Spodní odsazení na mobilu, aby plovoucí tlačítko AI nezakrylo konec obsahu.
          className="min-w-0 flex-1 overflow-y-auto p-4 pb-24 focus:outline-none md:p-8"
        >
          <Outlet />
        </main>
      </div>

      {chatOpen && <AiChatPanel onClose={closeChat} />}
      <Button
        id="ai-chat-launcher"
        hidden={chatOpen}
        aria-expanded={chatOpen}
        aria-label="AI asistent"
        title="AI asistent"
        className={`fixed right-4 bottom-4 h-12 w-12 rounded-full px-0 shadow-lg sm:right-6 sm:bottom-6 sm:h-10 sm:w-auto sm:px-4 ${chatOpen ? 'hidden' : ''}`}
        onClick={() => setChatOpen(true)}
      >
        <Bot className="h-5 w-5 sm:h-4 sm:w-4" aria-hidden />
        {/* Na úzkém displeji jen ikona, aby tlačítko nezakrývalo pole formulářů. */}
        <span className="hidden sm:inline">AI asistent</span>
      </Button>
    </div>
  );
}
