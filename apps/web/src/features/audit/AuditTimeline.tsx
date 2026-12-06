import type { ActorType, AuditLog } from '@eventos/shared';
import { formatPrague } from '@eventos/shared';
import { Badge, Card } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';

const actorLabels: Record<ActorType, string> = {
  USER: 'USER',
  AI: 'AI',
  SYSTEM: 'SYSTEM',
};

function summarizeChanges(changes: unknown): string {
  if (changes == null) return 'Bez detailu změn';
  if (typeof changes !== 'object') return String(changes);
  const entries = Object.entries(changes as Record<string, unknown>);
  if (entries.length === 0) return 'Bez detailu změn';
  return entries
    .map(([key, value]) => {
      if (value && typeof value === 'object' && 'before' in value && 'after' in value) {
        const diff = value as { before: unknown; after: unknown };
        return `${key}: ${String(diff.before)} → ${String(diff.after)}`;
      }
      if (key === 'after') return `nový stav: ${JSON.stringify(value)}`;
      return `${key}: ${JSON.stringify(value)}`;
    })
    .join(' · ');
}

export function ActorBadge({ actorType }: { actorType: ActorType }) {
  return (
    <Badge
      className={cn(
        actorType === 'AI' && 'bg-violet-100 text-violet-800 ring-1 ring-violet-200',
        actorType === 'SYSTEM' && 'bg-sky-100 text-sky-800',
        actorType === 'USER' && 'bg-slate-100 text-slate-700',
      )}
    >
      {actorLabels[actorType]}
    </Badge>
  );
}

export function AuditTimeline({
  rows,
  emptyTitle = 'Žádná historie',
  emptyDescription = 'Pro zvolené filtry zatím nejsou žádné záznamy.',
}: {
  rows: AuditLog[];
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  if (rows.length === 0) {
    return (
      <Card className="text-center text-sm text-slate-600" role="status">
        <p className="font-medium text-slate-800">{emptyTitle}</p>
        <p className="mt-1">{emptyDescription}</p>
      </Card>
    );
  }

  return (
    <ol className="space-y-3" aria-label="Časová osa změn">
      {rows.map((row) => (
        <li key={row.id}>
          <Card
            className={cn(
              'border-l-4 py-4',
              row.actorType === 'AI' && 'border-l-violet-500 bg-violet-50/40',
              row.actorType === 'SYSTEM' && 'border-l-sky-500',
              row.actorType === 'USER' && 'border-l-slate-300',
            )}
          >
            <div className="flex flex-wrap items-center gap-2">
              <time dateTime={row.createdAt} className="text-sm font-medium text-slate-800">
                {formatPrague(row.createdAt)}
              </time>
              <ActorBadge actorType={row.actorType} />
              <span className="text-xs text-slate-500">
                {row.entityType}
                {row.entityId ? ` · ${row.entityId}` : ''}
              </span>
            </div>
            <p className="mt-2 text-sm font-medium">{row.action}</p>
            <p className="mt-1 break-words text-sm text-slate-600">{summarizeChanges(row.changes)}</p>
            {row.actorType === 'AI' && (
              <p className="mt-2 text-xs text-violet-700">Změna po potvrzeném AI návrhu</p>
            )}
            {row.actorId && <p className="mt-1 text-xs text-slate-500">Aktér: {row.actorId}</p>}
          </Card>
        </li>
      ))}
    </ol>
  );
}
