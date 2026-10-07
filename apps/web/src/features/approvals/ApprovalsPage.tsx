import { Placeholder } from '@/components/Placeholder';

export function ApprovalsPage() {
  return (
    <Placeholder
      title="Schvalování rezervací"
      useCase="UC6"
      workPackages={['WP-FE-20', 'WP-B-20']}
      description="Fronta rezervací ve stavu PENDING pro správce prostor."
      todo={[
        'GET /api/reservations?status=PENDING',
        'Schválit / zamítnout s důvodem',
        'Zobrazit případné konflikty',
      ]}
    />
  );
}
