import { Placeholder } from '@/components/Placeholder';
import { Link, useLocation } from 'react-router';
import { RoomSelectionSchema, formatPrague } from '@eventos/shared';
import { Card } from '@/components/ui/primitives';

export function CreateEventPage() {
  const { state } = useLocation();
  const parsed = RoomSelectionSchema.safeParse((state as { selection?: unknown } | null)?.selection);
  return (
    <div className="space-y-5">
      {parsed.success && (
        <Card>
          <h2 className="text-lg font-semibold">Vybraný termín</h2>
          <p className="mt-2">
            {formatPrague(parsed.data.startsAt)} až {formatPrague(parsed.data.endsAt)} ·{' '}
            {parsed.data.expectedAttendees} účastníků
          </p>
          <Link className="mt-2 inline-block text-brand-700 underline" to={`/rooms/${parsed.data.roomId}`}>
            Zobrazit vybranou místnost
          </Link>
          <p className="mt-3 text-sm text-amber-800">
            Vybraný termín byl předán. Akce ani rezervace zatím nevznikla. Vytváření akcí zatím není dostupné.
          </p>
        </Card>
      )}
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
    </div>
  );
}
