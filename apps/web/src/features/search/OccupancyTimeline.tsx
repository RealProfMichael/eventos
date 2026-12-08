import { formatPrague, type OccupancyItem } from '@eventos/shared';
const kindLabel = {
  SCHEDULE: 'Výuka a rozvrh STAG',
  RESERVATION: 'Rezervace',
  PENDING: 'Čeká na schválení',
  BLOCK: 'Blokace',
};
const colors = {
  SCHEDULE: 'bg-indigo-500',
  RESERVATION: 'bg-brand-500',
  PENDING: 'bg-amber-500',
  BLOCK: 'bg-rose-500',
};
const displayKind = (item: OccupancyItem) =>
  item.kind === 'RESERVATION' && item.reservationStatus === 'PENDING' ? 'PENDING' : item.kind;
const clock = (value: string | Date) => formatPrague(value, { hour: '2-digit', minute: '2-digit' });

/** A compact picture supplements the accessible text intervals; it never implies verified coverage. */
export function OccupancyTimeline({
  items,
  from,
  to,
  verified,
}: {
  items: OccupancyItem[];
  from: string;
  to: string;
  verified?: boolean;
}) {
  const start = Date.parse(from),
    end = Date.parse(to),
    length = end - start;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
        {(['SCHEDULE', 'RESERVATION', 'PENDING', 'BLOCK'] as const)
          .filter((kind) => items.some((item) => displayKind(item) === kind))
          .map((kind) => (
            <span key={kind} className="inline-flex items-center gap-1.5">
              <i aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${colors[kind]}`} /> {kindLabel[kind]}
            </span>
          ))}
        <span className="inline-flex items-center gap-1.5">
          <i aria-hidden="true" className="h-2.5 w-2.5 rounded-sm border border-slate-300 bg-slate-100" />
          {verified ? 'Volno' : 'Neověřená dostupnost'}
        </span>
      </div>
      <div
        aria-hidden="true"
        className="relative h-4 overflow-hidden rounded-full bg-slate-100 ring-1 ring-slate-200"
      >
        {items.map((item) => {
          const left = Math.max(start, Date.parse(item.startsAt)),
            right = Math.min(end, Date.parse(item.endsAt));
          return right > left ? (
            <span
              key={`${item.kind}-${item.refId}`}
              className={`absolute top-0 h-full ${colors[displayKind(item)]}`}
              style={{
                left: `${(100 * (left - start)) / length}%`,
                width: `${(100 * (right - left)) / length}%`,
              }}
            />
          ) : null;
        })}
      </div>
      <div className="flex justify-between text-xs tabular-nums text-slate-500">
        <span>{clock(from)}</span>
        {length >= 4 * 3_600_000 &&
          [1, 2, 3].map((tick) => <span key={tick}>{clock(new Date(start + (length * tick) / 4))}</span>)}
        <span>{clock(to) === '00:00' ? '24:00' : clock(to)}</span>
      </div>
      {items.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm text-slate-700">
          {items.map((item) => (
            <li
              key={`${item.kind}-${item.refId}`}
              className="flex flex-wrap items-baseline gap-x-3 px-3 py-2"
            >
              <span className="whitespace-nowrap font-semibold tabular-nums">
                {clock(item.startsAt)}–{clock(item.endsAt)}
              </span>
              <span className="break-words">{item.title}</span>
              <span className="text-xs text-slate-500">{kindLabel[displayKind(item)]}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-600">
          {verified ? 'Celý interval je volný.' : 'Bez evidované obsazenosti. Dostupnost čeká na ověření.'}
        </p>
      )}
    </div>
  );
}
