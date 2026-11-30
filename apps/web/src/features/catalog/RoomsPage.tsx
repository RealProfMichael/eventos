import type { Building, Room } from '@eventos/shared';
import { useQuery } from '@tanstack/react-query';
import { Building2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Badge, Card, Input, PageHeader } from '@/components/ui/primitives';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Select nemůže mít prázdnou hodnotu, "žádný filtr" proto značí tento zástupce. */
const ALL = '__all__';
const facultyBuildings = [
  { code: 'J', label: 'Fakulta informatiky a managementu' },
  { code: 'C', label: 'Pedagogická fakulta' },
  { code: 'S', label: 'Přírodovědecká fakulta' },
  { code: 'B', label: 'Filozofická fakulta' },
];

function FilterSelect({
  id,
  label,
  value,
  onChange,
  options,
  allLabel,
  disabled = false,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  allLabel: string;
  /** Nabídka není k dispozici (např. nenačtený katalog), výběr je zakázaný. */
  disabled?: boolean;
  hint?: string;
}) {
  // Už vybraná hodnota musí zůstat v nabídce, i když se katalog nenačetl.
  const shown = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? '' : v)} disabled={disabled}>
        <SelectTrigger id={id} className="w-full" aria-describedby={hint ? `${id}-hint` : undefined}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {shown.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-amber-700">
          {hint}
        </p>
      )}
    </div>
  );
}

/**
 * UC11 – Katalog budov a místností.
 * REFERENČNÍ STRÁNKA: ukazuje vzor useQuery + api klient + typy ze @eventos/shared.
 * TODO(WP-FE-03): mapa budov (GPS ze STAG) a stránkování až po dohodě kontraktu
 */
export function RoomsPage() {
  const [buildingCode, setBuildingCode] = useState('');
  const [type, setType] = useState('');
  const [feature, setFeature] = useState('');
  const [minCapacity, setMinCapacity] = useState('');
  const [q, setQ] = useState('');

  const buildings = useQuery({ queryKey: ['buildings'], queryFn: () => api.get<Building[]>('/buildings') });
  // Nefiltrovaný seznam: z něj se berou nabídky typů a vybavení a počty místností v kartách budov.
  const allRooms = useQuery({ queryKey: ['rooms', 'all'], queryFn: () => api.get<Room[]>('/rooms') });
  const rooms = useQuery({
    queryKey: ['rooms', buildingCode, type, feature, minCapacity, q],
    queryFn: () => api.get<Room[]>('/rooms', { buildingCode, type, feature, minCapacity, q }),
  });

  const { types, features, countByBuilding } = useMemo(() => {
    const all = allRooms.data ?? [];
    const counts = new Map<string, number>();
    for (const r of all) counts.set(r.buildingCode, (counts.get(r.buildingCode) ?? 0) + 1);
    return {
      types: [...new Set(all.map((r) => r.type))].sort(),
      features: [...new Set(all.flatMap((r) => r.features))].sort(),
      countByBuilding: counts,
    };
  }, [allRooms.data]);

  // Pomocný katalog se musí úspěšně načíst. Chybějící data nejsou prázdný katalog (žádná falešná nula).
  const catalogReady = allRooms.isSuccess;
  const catalogHint = allRooms.isError ? 'Nabídka není dostupná, přehled místností se nenačetl.' : undefined;
  const roomCountLabel = (code: string) =>
    catalogReady
      ? countByBuilding.has(code)
        ? `Místnosti v nabídce: ${countByBuilding.get(code)}`
        : 'Aktuálně bez místností v nabídce'
      : allRooms.isError
        ? 'počet nedostupný'
        : 'počet se načítá…';

  const hasFilter = Boolean(buildingCode || type || feature || minCapacity || q);
  const resetFilters = () => {
    setBuildingCode('');
    setType('');
    setFeature('');
    setMinCapacity('');
    setQ('');
  };

  return (
    <div>
      <PageHeader
        title="Budovy a místnosti"
        description={
          import.meta.env.VITE_USE_MOCKS === 'true'
            ? 'Ukázkový katalog. Dostupnost místností není ověřená.'
            : 'Katalog UHK STAG. Aktuální dostupnost ověřujte podle pokrytí rozvrhu.'
        }
      />

      {allRooms.isError && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          <span>
            Nepodařilo se načíst přehled místností. Počty v kartách budov a nabídky typu a vybavení jsou
            dočasně nedostupné, výsledky hledání níže to neovlivňuje.
          </span>
          <Button variant="outline" size="sm" onClick={() => allRooms.refetch()}>
            Zkusit znovu
          </Button>
        </div>
      )}

      {buildings.data && buildings.data.length > 0 && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {facultyBuildings.map(({ code, label }) => {
            const b = buildings.data.find((item) => item.code === code);
            const active = buildingCode === code;
            return (
              <button
                key={code}
                type="button"
                aria-pressed={active}
                onClick={() => setBuildingCode(active ? '' : code)}
                className={cn(
                  'flex items-start gap-3 rounded-xl border bg-white p-4 text-left shadow-sm hover:border-brand-300',
                  active ? 'border-brand-500 ring-2 ring-brand-100' : 'border-slate-200',
                )}
              >
                <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-600" />
                <span className="min-w-0">
                  <span className="block font-medium">{label}</span>
                  <span className="block truncate text-sm text-slate-500">
                    Budova {code}
                    {b?.address ? ` · ${b.address}` : ''}
                  </span>
                  <span className="mt-1 block text-xs text-slate-500">{roomCountLabel(code)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <Card className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <FilterSelect
          id="room-building"
          label="Budova"
          value={buildingCode}
          onChange={setBuildingCode}
          options={
            buildings.data
              ?.filter(
                (b) => facultyBuildings.some(({ code }) => code === b.code) || countByBuilding.has(b.code),
              )
              .map((b) => b.code) ?? []
          }
          allLabel="Všechny dostupné"
        />
        <FilterSelect
          id="room-type"
          label="Typ místnosti"
          value={type}
          onChange={setType}
          options={types}
          allLabel="Všechny"
          disabled={!catalogReady}
          hint={catalogHint}
        />
        <FilterSelect
          id="room-feature"
          label="Vybavení"
          value={feature}
          onChange={setFeature}
          options={features}
          allLabel="Libovolné"
          disabled={!catalogReady}
          hint={catalogHint}
        />
        <div>
          <label htmlFor="room-capacity" className="mb-1 block text-sm font-medium">
            Min. kapacita
          </label>
          <Input
            id="room-capacity"
            type="number"
            min={1}
            value={minCapacity}
            onChange={(e) => setMinCapacity(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="room-search" className="mb-1 block text-sm font-medium">
            Hledat
          </label>
          <Input
            id="room-search"
            placeholder="např. J8 nebo počítačová"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </Card>

      {rooms.isLoading && <LoadingState label="Načítám místnosti…" />}
      {rooms.error && (
        <ErrorState
          error={rooms.error}
          onRetry={() => {
            void rooms.refetch();
            if (allRooms.isError) void allRooms.refetch();
          }}
        />
      )}

      {rooms.data && rooms.data.length === 0 && (
        <EmptyState
          title="Žádná místnost neodpovídá filtrům"
          description={hasFilter ? 'Zkuste filtry zrušit nebo upravit.' : 'Katalog je zatím prázdný.'}
          action={
            hasFilter && (
              <Button variant="outline" size="sm" onClick={resetFilters}>
                Zrušit filtry
              </Button>
            )
          }
        />
      )}

      {rooms.data && rooms.data.length > 0 && (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-slate-500">
              <tr>
                <th className="px-4 py-3">Místnost</th>
                <th className="px-4 py-3">Typ</th>
                <th className="px-4 py-3">Kapacita</th>
                <th className="px-4 py-3">Patro</th>
                <th className="px-4 py-3">Vybavení</th>
              </tr>
            </thead>
            <tbody>
              {rooms.data.map((r) => (
                <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium">
                    <Link to={`/rooms/${r.id}`} className="text-brand-700 hover:underline">
                      {r.code}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{r.type}</td>
                  <td className="px-4 py-3">{r.capacity}</td>
                  <td className="px-4 py-3">{r.floor ?? '–'}</td>
                  <td className="space-x-1 px-4 py-3">
                    {r.features.map((f) => (
                      <Badge key={f}>{f}</Badge>
                    ))}
                    {r.requiresApproval && <Badge className="bg-amber-100 text-amber-800">schvalování</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
            Celkem {rooms.data.length}
          </p>
        </Card>
      )}
    </div>
  );
}
