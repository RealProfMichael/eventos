import { Placeholder } from '@/components/Placeholder';

export function AdminPage() {
  return (
    <Placeholder
      title="Administrace"
      useCase="UC10"
      workPackages={['WP-FE-24', 'WP-B-25', 'WP-B-22', 'WP-I-04']}
      description="Uživatelé a role, synchronizace STAG, blokace místností."
      todo={[
        'Tabulka uživatelů se změnou role (GET/PATCH /api/users)',
        'Stav posledních STAG synchronizací + tlačítko „Spustit“ (/api/admin/stag)',
        'Blokace místností – vytvořit / zrušit (/api/room-blocks)',
      ]}
    />
  );
}
