import { Placeholder } from '@/components/Placeholder';

export function CreateEventPage() {
  return (
    <Placeholder
      title="Nová akce"
      useCase="UC2"
      workPackages={['WP-FE-11', 'WP-B-13']}
      description="Průvodce: detaily akce → čas → výběr místnosti → souhrn s kontrolou konfliktů."
      todo={[
        'Krok 1: název, popis, počet účastníků, viditelnost, přihlašování',
        'Krok 2: datum a čas',
        'Krok 3: výběr místnosti (znovupoužij komponenty z features/search)',
        'Krok 4: souhrn + POST /api/availability/check + POST /api/events a /api/reservations',
      ]}
    />
  );
}
