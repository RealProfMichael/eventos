import { Placeholder } from '@/components/Placeholder';

export function EventDetailPage() {
  return (
    <Placeholder
      title="Detail akce"
      useCase="UC4 / UC5 / UC8"
      workPackages={['WP-FE-13', 'WP-FE-21', 'WP-FE-23', 'WP-B-14']}
      description="Informace o akci, rezervace, přihlášení účastníka, změny a historie."
      todo={[
        'Přihlásit / odhlásit (kapacita, čekací listina) – WP-FE-13',
        'Změnit rezervaci + výběr alternativy – WP-FE-21',
        'Timeline historie změn (USER / AI / SYSTEM) – WP-FE-23',
      ]}
    />
  );
}
