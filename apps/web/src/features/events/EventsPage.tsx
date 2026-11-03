import { Placeholder } from '@/components/Placeholder';

export function EventsPage() {
  return (
    <Placeholder
      title="Akce"
      useCase="UC4"
      workPackages={['WP-FE-13']}
      description="Seznam veřejných akcí, filtrování, přechod na detail. API akcí už je dostupné."
      todo={[
        'Napojit GET /api/events',
        'Karty akcí s datem, místností a obsazeností',
        'Tlačítko „Nová akce“ pro organizátory',
      ]}
    />
  );
}
