import { Placeholder } from '@/components/Placeholder';

export function SearchPage() {
  return (
    <Placeholder
      title="Najít volnou místnost"
      useCase="UC1"
      workPackages={['WP-FE-10', 'WP-B-10']}
      description="Např. „středa 13:00–16:00, 50 lidí, budova J, s projektorem“."
      todo={[
        'Formulář: datum, časové okno, délka, počet lidí, budovy, vybavení',
        'POST /api/availability/search → seřazené výsledky s volnými sloty a důvody',
        'Mini časová osa obsazenosti u každého výsledku',
        'Tlačítko „Vybrat“ → průvodce vytvořením akce s předvyplněnou místností',
      ]}
    />
  );
}
