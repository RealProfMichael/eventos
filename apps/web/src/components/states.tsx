import { AlertTriangle, Inbox, Loader2, Lock, ShieldQuestion, Wrench } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

/** Společný rámec všech stavů: ikona, nadpis, popis a volitelná akce. */
function StateCard({
  icon,
  title,
  description,
  tone = 'slate',
  action,
  role,
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  tone?: 'slate' | 'amber' | 'red';
  action?: ReactNode;
  role?: 'status' | 'alert';
}) {
  return (
    <Card
      role={role}
      className={cn(
        'flex flex-col items-center gap-2 px-6 py-10 text-center',
        tone === 'amber' && 'border-amber-200 bg-amber-50',
        tone === 'red' && 'border-red-200 bg-red-50',
      )}
    >
      <div
        className={cn(
          'text-slate-400',
          tone === 'amber' && 'text-amber-600',
          tone === 'red' && 'text-red-500',
        )}
      >
        {icon}
      </div>
      <p className="font-medium">{title}</p>
      {description && <p className="max-w-md text-sm text-slate-600">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </Card>
  );
}

export function LoadingState({ label = 'Načítám…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-10 text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

/**
 * Prázdný stav. Varianta `unverified` je pro rozvrh bez ověřeného pokrytí (UNVERIFIED_SCHEDULE):
 * prázdný výsledek tam NEZNAMENÁ, že je místnost volná.
 */
export function EmptyState({
  title,
  description,
  variant = 'empty',
  action,
}: {
  title: string;
  description?: ReactNode;
  variant?: 'empty' | 'unverified';
  action?: ReactNode;
}) {
  const unverified = variant === 'unverified';
  return (
    <StateCard
      tone={unverified ? 'amber' : 'slate'}
      icon={unverified ? <ShieldQuestion className="h-8 w-8" /> : <Inbox className="h-8 w-8" />}
      title={title}
      description={
        description ??
        (unverified ? 'Rozvrh není ověřen, prázdný výsledek neznamená, že je místnost volná.' : undefined)
      }
      action={action}
    />
  );
}

/** Chybový stav podle HTTP kódu z `ApiError` (viz docs/API.md): 403 oprávnění, 501 neimplementováno. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const status = error instanceof ApiError ? error.status : undefined;

  if (status === 403) {
    return (
      <StateCard
        role="alert"
        tone="amber"
        icon={<Lock className="h-8 w-8" />}
        title="Nemáte oprávnění"
        description="K této části nemá vaše role přístup. Pokud ho potřebujete, obraťte se na administrátora."
      />
    );
  }

  if (status === 501) {
    const details = error instanceof ApiError ? error.details : undefined;
    const workPackage = (details as { workPackage?: unknown } | undefined)?.workPackage;
    return (
      <StateCard
        role="alert"
        tone="amber"
        icon={<Wrench className="h-8 w-8" />}
        title="Zatím neimplementováno"
        description={
          typeof workPackage === 'string' ? (
            <>
              Tuto funkci dokončí pracovní balíček{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5">{workPackage}</code>.
            </>
          ) : (
            'Tuto funkci zatím API neposkytuje.'
          )
        }
      />
    );
  }

  return (
    <StateCard
      role="alert"
      tone="red"
      icon={<AlertTriangle className="h-8 w-8" />}
      title="Něco se nepovedlo"
      description={error instanceof Error ? error.message : 'Neočekávaná chyba.'}
      action={
        onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Zkusit znovu
          </Button>
        )
      }
    />
  );
}
