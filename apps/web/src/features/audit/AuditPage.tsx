import { Placeholder } from '@/components/Placeholder';

export function AuditPage() {
  return (
    <Placeholder
      title="Historie změn"
      useCase="UC8"
      workPackages={['WP-FE-23', 'WP-B-24']}
      description="Kdo, co a kdy změnil – včetně akcí provedených AI asistentem."
      todo={['GET /api/audit', 'Filtry: entita, typ aktéra (USER / AI / SYSTEM)', 'Zobrazení diffu změn']}
    />
  );
}
