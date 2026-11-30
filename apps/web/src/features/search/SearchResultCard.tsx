import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  formatPrague,
  toPragueInput,
  type AvailabilityResult,
  type AvailabilitySearch,
} from '@eventos/shared';
import { Badge, Card, Input } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { CoverageNotice } from './CoverageNotice';
import { OccupancyTimeline } from './OccupancyTimeline';
import { selectionForGap } from './search-time';
import { useRoomSelection } from './useRoomSelection';

export function SearchResultCard({
  result,
  query,
}: {
  result: AvailabilityResult;
  query: AvailabilitySearch;
}) {
  const [gapIndex, setGapIndex] = useState(0);
  const gap = result.freeSlots[gapIndex];
  const { submit, busy, error, clearError } = useRoomSelection();
  function select(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Native date controls may commit on blur. Read the submitted form, not a cached state value.
    const form = new FormData(event.currentTarget);
    void submit(() => selectionForGap(result.room.id, query, gap, String(form.get('startsAt') ?? '')));
  }
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link
            to={`/rooms/${result.room.id}`}
            className="text-xl font-semibold text-brand-700 hover:underline"
          >
            {result.room.buildingCode} / {result.room.code}
          </Link>
          <p className="mt-1 text-sm text-slate-600">
            {result.room.type} · {result.room.capacity} míst ·{' '}
            {result.room.features.join(', ') || 'Bez evidovaného vybavení'}
          </p>
        </div>
        <Badge>
          {result.room.requiresApproval ? 'Vyžaduje schválení' : 'Automatické potvrzení po kontrole'}
        </Badge>
      </div>
      <CoverageNotice coverage={result.coverage} />
      <ul className="my-3 space-y-1 text-sm text-slate-600">
        {result.reasons
          .filter((reason) => !reason.includes('rozvrh') && !reason.includes('schválení'))
          .map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
      </ul>
      <OccupancyTimeline
        items={result.occupancy}
        from={query.windowStart}
        to={query.windowEnd}
        verified={result.coverage.verified}
      />
      <form onSubmit={select}>
        <fieldset disabled={busy} className="mt-4 border-t border-slate-100 pt-4">
          <legend className="font-medium">Volný úsek</legend>
          <div className="mt-2 space-y-2">
            {result.freeSlots.map((slot, index) => (
              <label
                key={slot.startsAt}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm"
              >
                <input
                  type="radio"
                  name={`gap-${result.room.id}`}
                  checked={index === gapIndex}
                  onChange={() => {
                    setGapIndex(index);
                    clearError();
                  }}
                />
                {formatPrague(slot.startsAt)}–{formatPrague(slot.endsAt)}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1">
            <label htmlFor={`start-${result.room.id}`} className="mb-1 block text-sm font-medium">
              Začátek akce
            </label>
            <Input
              key={gap.startsAt}
              id={`start-${result.room.id}`}
              name="startsAt"
              type="datetime-local"

              defaultValue={toPragueInput(gap.startsAt)}
              disabled={busy}
              required
            />
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? 'Ověřuji…' : 'Vybrat a pokračovat'}
          </Button>
        </div>
      </form>
      <p className="mt-2 text-xs text-slate-500">
        Před pokračováním ověříme aktuální konflikty. Výběr termín nerezervuje.
      </p>
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </p>
      )}
    </Card>
  );
}
