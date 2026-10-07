import { Placeholder } from '@/components/Placeholder';

export function EventsPage() {
  return (
    <Placeholder
      title="Akce"
      useCase="UC4"
      workPackages={['WP-FE-13', 'WP-B-12']}
      description="Seznam veřejných akcí, filtrování, přechod na detail."
      todo={[
        'GET /api/events',
        'Karty akcí s datem, místností a obsazeností',
        'Tlačítko „Nová akce“ pro organizátory',
      ]}
    />
  );
}
