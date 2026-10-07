import { Placeholder } from '@/components/Placeholder';

export function NotificationsPage() {
  return (
    <Placeholder
      title="Notifikace"
      useCase="UC9"
      workPackages={['WP-FE-22', 'WP-B-23']}
      description="Upozornění na změny akcí, schválení, výpadky místností."
      todo={['GET /api/notifications', 'Označit jako přečtené', 'Zvoneček s počtem nepřečtených v layoutu']}
    />
  );
}
