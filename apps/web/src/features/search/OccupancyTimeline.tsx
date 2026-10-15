import { formatPrague, type OccupancyItem } from '@eventos/shared';
const kindLabel = { SCHEDULE: 'Rozvrh STAG', RESERVATION: 'Rezervace', BLOCK: 'Blokace' };
const colors = { SCHEDULE: 'bg-indigo-500', RESERVATION: 'bg-amber-500', BLOCK: 'bg-rose-500' };

/** A compact picture supplements the accessible text intervals; it never implies verified coverage. */
export function OccupancyTimeline({ items, from, to }: { items: OccupancyItem[]; from: string; to: string }) {
  const start = Date.parse(from),
    end = Date.parse(to),
    length = end - start;
  return (
    <div>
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
              className={`absolute top-0 h-full ${colors[item.kind]}`}
              style={{
                left: `${(100 * (left - start)) / length}%`,
                width: `${(100 * (right - left)) / length}%`,
              }}
            />
          ) : null;
        })}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500">
        <span>{formatPrague(from, { hour: '2-digit', minute: '2-digit' })}</span>
        <span>
          {formatPrague(to, { hour: '2-digit', minute: '2-digit' }) === '00:00'
            ? '24:00'
            : formatPrague(to, { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
      {items.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs text-slate-600">
          {items.map((item) => (
            <li key={`${item.kind}-${item.refId}`}>
              <span className="font-medium">{kindLabel[item.kind]}</span> · {formatPrague(item.startsAt)}–
              {formatPrague(item.endsAt, { hour: '2-digit', minute: '2-digit' })} · {item.title}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-slate-500">V tomto intervalu nemáme žádnou evidovanou obsazenost.</p>
      )}
    </div>
  );
}
