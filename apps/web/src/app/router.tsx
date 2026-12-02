import { createBrowserRouter } from 'react-router';
import { AdminPage } from '@/features/admin/AdminPage';
import { ApprovalsPage } from '@/features/approvals/ApprovalsPage';
import { AuditPage } from '@/features/audit/AuditPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { PasswordPage } from '@/features/auth/PasswordPage';
import { PasswordRecoveryPage } from '@/features/auth/PasswordRecoveryPage';
import { CalendarPage } from '@/features/calendar/CalendarPage';
import { RoomDetailPage } from '@/features/catalog/RoomDetailPage';
import { RoomsPage } from '@/features/catalog/RoomsPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { CreateEventPage } from '@/features/events/CreateEventPage';
import { EventDetailPage } from '@/features/events/EventDetailPage';
import { EventsPage } from '@/features/events/EventsPage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { SearchPage } from '@/features/search/SearchPage';
import { AppLayout } from './AppLayout';
import { RequireRole } from './RequireRole';

/**
 * Všechny routy aplikace. Každá stránka žije ve své feature složce (src/features/<feature>).
 * Mapování na use casy: viz docs/02-use-cases/README.md.
 */
export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/forgot-password', element: <PasswordRecoveryPage key="forgot" /> },
  { path: '/reset-password', element: <PasswordRecoveryPage key="reset" reset /> },
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'account/password', element: <PasswordPage /> },
      {
        path: 'search',
        element: (
          <RequireRole roles={['ORGANIZER', 'SPACE_MANAGER']}>
            <SearchPage />
          </RequireRole>
        ),
      },
      { path: 'events', element: <EventsPage /> },
      {
        path: 'events/new',
        element: (
          <RequireRole roles={['ORGANIZER', 'SPACE_MANAGER']}>
            <CreateEventPage />
          </RequireRole>
        ),
      },
      { path: 'events/:id', element: <EventDetailPage /> },
      { path: 'calendar', element: <CalendarPage /> },
      { path: 'rooms', element: <RoomsPage /> },
      { path: 'rooms/:id', element: <RoomDetailPage /> },
      {
        path: 'approvals',
        element: (
          <RequireRole roles={['SPACE_MANAGER']}>
            <ApprovalsPage />
          </RequireRole>
        ),
      },
      { path: 'notifications', element: <NotificationsPage /> },
      { path: 'audit', element: <AuditPage /> },
      {
        path: 'admin',
        element: (
          <RequireRole roles={['ADMIN']}>
            <AdminPage />
          </RequireRole>
        ),
      },
      {
        path: '*',
        element: (
          <div>
            <h1 className="text-2xl font-semibold">Stránka neexistuje</h1>
            <p className="mt-2">Použijte navigaci vlevo.</p>
          </div>
        ),
      },
    ],
  },
]);
