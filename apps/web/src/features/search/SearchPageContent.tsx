import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import {
  AvailabilityResponseSchema,
  BuildingSchema,
  RoomSchema,
  formatPrague,
  type AvailabilitySearch,
} from '@eventos/shared';
import { Button } from '@/components/ui/button';
import { Card, Input, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';
import { defaultSearchWindow, searchFromForm } from './search-time';
import { SearchResultCard } from './SearchResultCard';

export function SearchPageContent() {
  const [params] = useSearchParams();
  const [defaults] = useState(defaultSearchWindow);
  const [inputError, setInputError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<AvailabilitySearch | null>(null);
  const buildings = useQuery({
    queryKey: ['buildings'],
    queryFn: async () => BuildingSchema.array().parse(await api.get('/buildings')),
  });
  const rooms = useQuery({
    queryKey: ['rooms', 'filter-options'],
    queryFn: async () => RoomSchema.array().parse(await api.get('/rooms')),
  });
  const search = useMutation({
    mutationFn: async (input: AvailabilitySearch) =>
      AvailabilityResponseSchema.parse(await api.post('/availability/search', input)),
  });
  const roomTypes = [...new Set(rooms.data?.map((room) => room.type) ?? [])].sort();
  const features = [...new Set(rooms.data?.flatMap((room) => room.features) ?? [])].sort();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setInputError(null);
    try {
      const input = searchFromForm(new FormData(event.currentTarget));
      setSubmitted(input);
      search.mutate(input);
    } catch (problem) {
      setInputError(problem instanceof Error ? problem.message : 'Zkontrolujte zadání.');
    }
  }
  return (
    <div className="mx-auto max-w-5xl pb-16">
      <PageHeader
        title="Najít volnou místnost"
        description="Vyberte časové okno a délku akce. Zobrazíme jen místnosti s ověřeným pokrytím rozvrhu. Všechny časy jsou v časovém pásmu Praha."
      />
      {import.meta.env.VITE_USE_MOCKS === 'true' && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Ukázkový režim: výsledky pocházejí z mock dat, nikoli ze živého STAG.
        </p>
      )}
      <Card className="mb-6">
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="search-from" className="mb-1 block text-sm font-medium">
              Začátek okna · Praha
            </label>
            <Input id="search-from" name="from" type="datetime-local" defaultValue={defaults.from} required />
          </div>
          <div>
            <label htmlFor="search-to" className="mb-1 block text-sm font-medium">
              Konec okna · Praha
            </label>
            <Input id="search-to" name="to" type="datetime-local" defaultValue={defaults.to} required />
          </div>
          <div>
            <label htmlFor="search-duration" className="mb-1 block text-sm font-medium">
              Délka akce v minutách
            </label>
            <Input
              id="search-duration"
              name="duration"
              type="number"
              min={15}
              step={1}
              defaultValue={60}
              placeholder="Prázdné = celé okno"
            />
            <p className="mt-1 text-xs text-slate-500">Prázdná délka požaduje volno po celé okno.</p>
          </div>
          <div>
            <label htmlFor="search-capacity" className="mb-1 block text-sm font-medium">
              Počet účastníků
            </label>
            <Input
              id="search-capacity"
              name="capacity"
              type="number"
              min={1}
              step={1}
              defaultValue={params.get('capacity') ?? 50}
              required
            />
          </div>
          <div>
            <label htmlFor="search-building" className="mb-1 block text-sm font-medium">
              Budova
            </label>
            <select
              id="search-building"
              name="building"
              defaultValue={params.get('building') ?? ''}
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Všechny budovy</option>
              {buildings.data?.map((building) => (
                <option key={building.id} value={building.code}>
                  {building.code} – {building.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="search-type" className="mb-1 block text-sm font-medium">
              Typ místnosti
            </label>
            <select
              id="search-type"
              name="type"
              className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Všechny typy</option>
              {roomTypes.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="search-features" className="mb-1 block text-sm font-medium">
              Požadované vybavení · oddělte čárkou
            </label>
            <Input
              id="search-features"
              name="features"
              list="known-features"
              placeholder="např. PC, projektor"
            />
            <datalist id="known-features">
              {features.map((feature) => (
                <option key={feature} value={feature} />
              ))}
            </datalist>
            {features.length > 0 && (
              <p className="mt-1 text-xs text-slate-500">V katalogu: {features.join(', ')}</p>
            )}
          </div>
          <div className="flex items-end">
            <Button type="submit" disabled={search.isPending} className="w-full">
              {search.isPending ? 'Hledám…' : 'Vyhledat místnosti'}
            </Button>
          </div>
        </form>
      </Card>
      {(buildings.error || rooms.error) && (
        <p role="alert" className="mb-4 text-sm text-rose-700">
          Filtry se nepodařilo úplně načíst. Vyhledávat lze i bez nich.
        </p>
      )}
      {inputError && (
        <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-rose-800">
          {inputError}
        </p>
      )}
      {search.isPending && (
        <p role="status" className="text-slate-600">
          Ověřuji kapacitu, rozvrhy, rezervace a blokace…
        </p>
      )}
      {search.error && (
        <p role="alert" className="rounded-lg bg-rose-50 p-4 text-rose-800">
          Vyhledávání selhalo: {search.error.message}
        </p>
      )}
      {search.isSuccess && submitted && (
        <section aria-label="Výsledky vyhledávání" className="space-y-4">
          <div aria-live="polite">
            <h2 className="text-lg font-semibold">
              {search.data.summary.availableRooms > 0
                ? `Vhodné místnosti: ${search.data.summary.availableRooms}`
                : 'Žádná ověřená možnost'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {formatPrague(submitted.windowStart)} až {formatPrague(submitted.windowEnd)} · ověřeno{' '}
              {search.data.summary.verifiedRooms} z {search.data.summary.matchingRooms} místností
              odpovídajících filtrům.
            </p>
          </div>
          {search.data.summary.unverifiedRooms > 0 && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              U {search.data.summary.unverifiedRooms} místností nemáme pro celé období ověřený rozvrh.
              Nezahrnujeme je mezi volné možnosti.
            </p>
          )}
          {search.data.items.length === 0 && (
            <Card>
              <p>
                {search.data.summary.matchingRooms === 0
                  ? 'Žádná aktivní místnost nesplňuje zadanou kapacitu a filtry.'
                  : search.data.summary.verifiedRooms === 0
                    ? 'Nejdříve je potřeba načíst rozvrh pro vybrané období. Zkuste jiné datum nebo budovu.'
                    : 'V ověřených místnostech není dostatečně dlouhý volný interval. Zkuste kratší akci, jiné okno nebo filtry.'}
              </p>
            </Card>
          )}
          {search.data.items.map((result) => (
            <SearchResultCard
              key={`${result.room.id}-${search.submittedAt}`}
              result={result}
              query={submitted}
            />
          ))}
          {search.data.summary.availableRooms > search.data.items.length && (
            <p className="text-sm text-slate-500">
              Zobrazeno {search.data.items.length} nejvhodnějších výsledků. Zpřesněte filtry pro další
              možnosti.
            </p>
          )}
        </section>
      )}
      {search.isIdle && !inputError && (
        <p className="text-sm text-slate-500">
          Začněte zadáním požadavků. Výsledky nejsou rezervace; dostupnost se znovu kontroluje při každé
          změně.
        </p>
      )}
    </div>
  );
}
