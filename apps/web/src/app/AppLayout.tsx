import { RoleLabels } from '@eventos/shared';
import { Bot, CalendarCheck2, LogOut } from 'lucide-react';
import { useState } from 'react';
import { Navigate, NavLink, Outlet } from 'react-router';
import { Button } from '@/components/ui/button';
import { AiChatPanel } from '@/features/ai-chat/AiChatPanel';
import { useAuth } from '@/lib/auth';
import { cn } from '@/lib/utils';
import { navItems } from './navigation';

export function AppLayout() {
  const { user, loading, logout, hasRole } = useAuth();
  const [chatOpen, setChatOpen] = useState(false);

  if (loading) return <div className="grid h-full place-items-center text-slate-500">Načítám…</div>;
  if (!user) return <Navigate to="/login" replace />;

  return (
    <div className="flex h-full">
      <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="flex items-center gap-2 px-5 py-5 text-lg font-semibold">
          <CalendarCheck2 className="h-6 w-6 text-brand-600" /> EventOS
        </div>
        <nav className="flex-1 space-y-1 px-3">
          {navItems
            .filter((item) => !item.roles || hasRole(...item.roles))
            .map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100',
                    isActive && 'bg-brand-50 text-brand-700',
                  )
                }
              >
                <Icon className="h-4 w-4" /> {label}
              </NavLink>
            ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-sm">
          <div className="font-medium">{user.name}</div>
          <div className="text-slate-500">{RoleLabels[user.role]}</div>
          <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={logout}>
            <LogOut className="h-4 w-4" /> Odhlásit
          </Button>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-8">
        <Outlet />
      </main>

      {chatOpen && <AiChatPanel onClose={() => setChatOpen(false)} />}
      {!chatOpen && (
        <Button className="fixed right-6 bottom-6 rounded-full shadow-lg" onClick={() => setChatOpen(true)}>
          <Bot className="h-4 w-4" /> AI asistent
        </Button>
      )}
    </div>
  );
}
