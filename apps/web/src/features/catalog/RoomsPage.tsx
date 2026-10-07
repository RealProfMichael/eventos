import type { Building, Room } from '@eventos/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { Badge, Card, Input, PageHeader } from '@/components/ui/primitives';
import { api } from '@/lib/api';

/**
 * UC11 – Katalog budov a místností.
 * REFERENČNÍ STRÁNKA: ukazuje vzor useQuery + api klient + typy ze @eventos/shared.
 * TODO(WP-FE-03): lepší filtry (typ, vybavení), prázdné stavy, karta budovy; stránkování až po dohodě kontraktu
 */
export function RoomsPage() {
  const [buildingCode, setBuildingCode] = useState('');
  const [minCapacity, setMinCapacity] = useState('');
  const [q, setQ] = useState('');

  const buildings = useQuery({ queryKey: ['buildings'], queryFn: () => api.get<Building[]>('/buildings') });
  const rooms = useQuery({
    queryKey: ['rooms', buildingCode, minCapacity, q],
    queryFn: () => api.get<Room[]>('/rooms', { buildingCode, minCapacity, q }),
  });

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

      <Card className="mb-6 grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="room-building" className="mb-1 block text-sm font-medium">
            Budova
          </label>
          <select
            id="room-building"
            className="h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            value={buildingCode}
            onChange={(e) => setBuildingCode(e.target.value)}
          >
            <option value="">Všechny</option>
            {buildings.data?.map((b) => (
              <option key={b.id} value={b.code}>
                {b.code} – {b.address ?? b.name}
              </option>
            ))}
          </select>
        </div>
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

      {rooms.isLoading && <p className="text-slate-500">Načítám místnosti…</p>}
      {rooms.error && <p className="text-red-600">Chyba: {(rooms.error as Error).message}</p>}

      {rooms.data && (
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
