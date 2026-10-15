import { formatPrague, type ScheduleCoverage } from '@eventos/shared';
export function CoverageNotice({ coverage }: { coverage: ScheduleCoverage }) {
  const classes = coverage.verified
    ? coverage.source === 'LIVE'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
      : 'border-amber-200 bg-amber-50 text-amber-900'
    : 'border-rose-200 bg-rose-50 text-rose-900';
  return (
    <div className={`rounded-lg border p-3 text-sm ${classes}`}>
      <p className="font-medium">
        {coverage.verified
          ? coverage.source === 'LIVE'
            ? 'Dostupnost ověřena v živém rozvrhu'
            : 'Dostupnost ověřena v uloženém testovacím rozvrhu'
          : 'Dostupnost nelze potvrdit'}
      </p>
      {!coverage.verified && (
        <p className="mt-1">
          Rozvrh pro celý interval chybí, je mimo známé období nebo není aktuální. Prázdná časová osa
          neznamená volno.
        </p>
      )}
      {coverage.source === 'FIXTURE' && (
        <p className="mt-1">
          Zdroj FIXTURE je offline podklad pro prototyp. Nejde o aktuální stav univerzity.
        </p>
      )}
      {coverage.syncedAt && (
        <p className="mt-1 text-xs">
          Načteno {formatPrague(coverage.syncedAt)}
          {coverage.coveredFrom && coverage.coveredTo
            ? ` · pokrytí ${formatPrague(coverage.coveredFrom)} až ${formatPrague(coverage.coveredTo)}`
            : ''}
        </p>
      )}
    </div>
  );
}
