import type { Role } from '@eventos/shared';
import {
  Bell,
  Building2,
  CalendarDays,
  CheckSquare,
  History,
  LayoutDashboard,
  PartyPopper,
  Search,
  Settings,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Pokud je uvedeno, položka se zobrazí jen těmto rolím (ADMIN vidí vše). */
  roles?: Role[];
}

/** Hlavní navigace. Novou stránku přidej sem a do router.tsx. */
export const navItems: NavItem[] = [
  { to: '/', label: 'Přehled', icon: LayoutDashboard },
  { to: '/search', label: 'Najít místnost', icon: Search, roles: ['ORGANIZER', 'SPACE_MANAGER'] },
  { to: '/events', label: 'Akce', icon: PartyPopper },
  { to: '/calendar', label: 'Kalendář', icon: CalendarDays },
  { to: '/rooms', label: 'Budovy a místnosti', icon: Building2 },
  { to: '/approvals', label: 'Schvalování', icon: CheckSquare, roles: ['SPACE_MANAGER'] },
  { to: '/notifications', label: 'Notifikace', icon: Bell },
  { to: '/audit', label: 'Historie změn', icon: History, roles: ['ORGANIZER', 'SPACE_MANAGER'] },
  { to: '/admin', label: 'Administrace', icon: Settings, roles: ['ADMIN'] },
];

/** Titulek záložky pro danou cestu, např. „Kalendář – EventOS“ (i pro podstránky jako /events/123). */
export function pageTitle(pathname: string): string {
  const current = navItems.find((item) =>
    item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(`${item.to}/`),
  );
  return current ? `${current.label} – EventOS` : 'EventOS';
}
