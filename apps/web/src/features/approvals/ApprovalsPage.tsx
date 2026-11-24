import { Placeholder } from '@/components/Placeholder';

export function ApprovalsPage() {
  return (
    <Placeholder
      title="Schvalování rezervací"
      useCase="UC6"
      workPackages={['WP-FE-20', 'WP-B-20']}
      description="Fronta rezervací ve stavu PENDING pro správce prostor."
      todo={[
        'Napojit GET /api/reservations/approval-queue',
        'Schválit / zamítnout s důvodem',
        'Zobrazit případné konflikty',
      ]}
    />
  );
}
