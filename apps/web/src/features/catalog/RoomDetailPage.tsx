import { Placeholder } from '@/components/Placeholder';

export function RoomDetailPage() {
  return (
    <Placeholder
      title="Detail místnosti"
      useCase="UC11"
      workPackages={['WP-FE-04', 'WP-B-04']}
      description="Informace o místnosti a její týdenní obsazenost (STAG rozvrh + rezervace + blokace)."
      todo={[
        'GET /api/rooms/:id – základní údaje (hotovo v API)',
        'GET /api/rooms/:id/occupancy?from&to – týdenní timeline (WP-B-04)',
        'Tlačítko „Rezervovat tuto místnost“ → průvodce vytvořením akce',
      ]}
    />
  );
}
