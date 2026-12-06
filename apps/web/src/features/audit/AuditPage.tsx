import { ActorTypes, type ActorType, type AuditQuery } from '@eventos/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, Input, PageHeader } from '@/components/ui/primitives';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { auditApi } from '@/lib/audit';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { AuditTimeline } from './AuditTimeline';

const ALL = '__all__';
const PERIODS = [
  { value: '7', label: '7 dní' },
  { value: '30', label: '30 dní' },
  { value: '90', label: '90 dní' },
  { value: 'all', label: 'Bez omezení' },
] as const;

export function AuditPage() {
  const { user } = useAuth();
  const [entityType, setEntityType] = useState('');
  const [entityId, setEntityId] = useState('');
  const [action, setAction] = useState('');
  const [actorType, setActorType] = useState<ActorType | ''>('');
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['value']>('30');

  const query: AuditQuery = {
    ...(entityType ? { entityType } : {}),
    ...(entityId.trim() ? { entityId: entityId.trim() } : {}),
    ...(actorType ? { actorType } : {}),
  };

  const audit = useQuery({
    queryKey: ['audit', user?.id, query],
    queryFn: () => auditApi.list(query),
    enabled: !!user,
    retry: false,
  });

  const filtered = useMemo(() => {
    const rows = audit.data ?? [];
    const byAction = action.trim()
      ? rows.filter((row) => row.action.toLowerCase().includes(action.trim().toLowerCase()))
      : rows;
    if (period === 'all') return byAction;
    const cutoff = Date.now() - Number(period) * 86_400_000;
    return byAction.filter((row) => Date.parse(row.createdAt) >= cutoff);
  }, [audit.data, action, period]);

  const hasFilter = Boolean(entityType || entityId.trim() || action.trim() || actorType || period !== 'all');
  const reset = () => {
    setEntityType('');
    setEntityId('');
    setAction('');
    setActorType('');
    setPeriod('30');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Historie změn"
        description="Kdo, co a kdy změnil – včetně akcí potvrzených AI asistentem."
      />

      <Card className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        <div>
          <label htmlFor="audit-entity-type" className="mb-1 block text-sm font-medium">
            Entita
          </label>
          <Select value={entityType || ALL} onValueChange={(v) => setEntityType(v === ALL ? '' : v)}>
            <SelectTrigger id="audit-entity-type" className="w-full">
              <SelectValue placeholder="Vše" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Vše</SelectItem>
              {['Event', 'Reservation', 'Registration'].map((value) => (
                <SelectItem key={value} value={value}>
                  {value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="audit-entity-id" className="mb-1 block text-sm font-medium">
            ID entity
          </label>
          <Input
            id="audit-entity-id"
            value={entityId}
            onChange={(e) => setEntityId(e.target.value)}
            placeholder="např. event-demo-1"
          />
        </div>
        <div>
          <label htmlFor="audit-action" className="mb-1 block text-sm font-medium">
            Akce
          </label>
          <Input
            id="audit-action"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="created, changed…"
          />
        </div>
        <div>
          <label htmlFor="audit-actor" className="mb-1 block text-sm font-medium">
            Typ aktéra
          </label>
          <Select
            value={actorType || ALL}
            onValueChange={(v) => setActorType(v === ALL ? '' : (v as ActorType))}
          >
            <SelectTrigger id="audit-actor" className="w-full">
              <SelectValue placeholder="Vše" />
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
          <label htmlFor="audit-period" className="mb-1 block text-sm font-medium">
            Období
          </label>
          <Select value={period} onValueChange={(v) => setPeriod(v as typeof period)}>
            <SelectTrigger id="audit-period" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {hasFilter && (
          <div className="md:col-span-2 xl:col-span-5">
            <Button type="button" variant="outline" onClick={reset}>
              Zrušit filtry
            </Button>
          </div>
        )}
      </Card>

      {!user ? (
        <p role="alert">Pro zobrazení historie se přihlaste.</p>
      ) : audit.isPending ? (
        <LoadingState label="Načítám historii změn…" />
      ) : audit.isError ? (
        audit.error instanceof ApiError && (audit.error.status === 403 || audit.error.status === 404) ? (
          <EmptyState
            title="Historie není dostupná"
            description="K požadovaným záznamům nemáte přístup, nebo neexistují."
          />
        ) : (
          <ErrorState error={audit.error} onRetry={() => void audit.refetch()} />
        )
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Žádné záznamy"
          description="Filtry nevrátily žádnou historii."
          action={
            hasFilter ? (
              <Button type="button" variant="outline" onClick={reset}>
                Zrušit filtry
              </Button>
            ) : undefined
          }
        />
      ) : (
        <AuditTimeline rows={filtered} />
      )}
    </div>
  );
}
