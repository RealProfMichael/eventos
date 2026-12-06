import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Placeholder } from '@/components/Placeholder';
import { Card, PageHeader } from '@/components/ui/primitives';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ActorTypes, type ActorType } from '@eventos/shared';
import { useMemo, useState } from 'react';
import { AuditTimeline } from '@/features/audit/AuditTimeline';
import { auditApi } from '@/lib/audit';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const ALL = '__all__';

/**
 * UC4/UC5 zůstávají na WP-FE-13 / WP-FE-21 (otevřené PR).
 * WP-FE-23 doplňuje sekci Historie na stejném detailu.
 */
export function EventDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [actorType, setActorType] = useState<ActorType | ''>('');
  const [period, setPeriod] = useState<'7' | '30' | 'all'>('30');

  const audit = useQuery({
    queryKey: ['audit', 'event', user?.id, id, actorType],
    queryFn: () =>
      auditApi.list({
        ...(id ? { entityId: id } : {}),
        ...(actorType ? { actorType } : {}),
      }),
    enabled: !!user && !!id,
    retry: false,
  });

  const rows = useMemo(() => {
    // GET /audit?entityId=… vrací záznamy se stejným entityId (Event i související entity se stejným id).
    // Plné napojení rezervací/přihlášek doplní B-24 + FE-13 detail.
    const source = (audit.data ?? []).filter((row) => row.entityId === id);
    if (period === 'all') return source;
    const cutoff = Date.now() - Number(period) * 86_400_000;
    return source.filter((row) => Date.parse(row.createdAt) >= cutoff);
  }, [audit.data, id, period]);

  return (
    <div className="space-y-6">
      <Link to="/events" className="inline-block text-sm text-brand-700 underline">
        Zpět na akce
      </Link>

      <Placeholder
        title="Detail akce"
        useCase="UC4 / UC5"
        workPackages={['WP-FE-13', 'WP-FE-21', 'WP-B-14']}
        description="Informace o akci, rezervace, přihlášení účastníka a změny termínu doplní otevřené FE balíčky."
        todo={[
          'Přihlásit / odhlásit (kapacita, čekací listina) – WP-FE-13',
          'Změnit rezervaci + výběr alternativy – WP-FE-21',
        ]}
      />

      <section aria-labelledby="event-history-heading" className="space-y-4">
        <PageHeader title="Historie" description="Časová osa změn této akce (UC8 / WP-FE-23)." />
        <Card className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="event-audit-actor" className="mb-1 block text-sm font-medium">
              Aktér
            </label>
            <Select
              value={actorType || ALL}
              onValueChange={(v) => setActorType(v === ALL ? '' : (v as ActorType))}
            >
              <SelectTrigger id="event-audit-actor" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>Vše</SelectItem>
                {ActorTypes.map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label htmlFor="event-audit-period" className="mb-1 block text-sm font-medium">
              Období
            </label>
            <Select value={period} onValueChange={(v) => setPeriod(v as typeof period)}>
              <SelectTrigger id="event-audit-period" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7">7 dní</SelectItem>
                <SelectItem value="30">30 dní</SelectItem>
                <SelectItem value="all">Bez omezení</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </Card>

        <h2 id="event-history-heading" className="sr-only">
          Historie změn akce {id}
        </h2>

        {!user ? (
          <p role="alert">Pro zobrazení historie se přihlaste.</p>
        ) : !id ? (
          <p role="alert">Chybí odkaz na akci.</p>
        ) : audit.isPending ? (
          <LoadingState label="Načítám historii akce…" />
        ) : audit.isError ? (
          audit.error instanceof ApiError && (audit.error.status === 403 || audit.error.status === 404) ? (
            <EmptyState
              title="Historie není dostupná"
              description="K historii této akce nemáte přístup, nebo akce neexistuje."
            />
          ) : (
            <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />
          )
        ) : (
          <AuditTimeline
            rows={rows}
            emptyTitle="Akce zatím nemá historii"
            emptyDescription="Zatím tu nejsou žádné zaznamenané změny."
          />
        )}
      </section>
    </div>
  );
}
