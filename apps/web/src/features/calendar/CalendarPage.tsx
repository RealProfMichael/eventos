import { Placeholder } from '@/components/Placeholder';

export function CalendarPage() {
  return (
    <Placeholder
      title="Kalendář"
      useCase="UC3"
      workPackages={['WP-FE-12', 'WP-B-15']}
      description="Měsíční a týdenní přehled akcí a obsazenosti."
      todo={[
        'Přidat FullCalendar (@fullcalendar/react)',
        'GET /api/calendar?from&to',
        'Filtry: budova, místnost, jen moje',
      ]}
    />
  );
}
