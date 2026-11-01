# Časový kontext AI (mezikrok WP-A-13)

Čisté funkce v `apps/api/src/modules/ai/ai-time.ts` připravují časovou část
budoucího asistenta. Nepotřebují provider, API klíč, databázi ani MCP.

## Použití při propojení s agentem

```typescript
import { buildAiTimePrompt, createAiTimeContext, resolveAiTimeRange } from './ai-time';

// Zavolat znovu pro každý tah; v testech předat pevný čas.
const now = new Date();
const systemTimeSection = buildAiTimePrompt(now);

// Příklad již upřesněného požadavku: zítra 13:00–16:00, stejný kalendářní den.
const context = createAiTimeContext(now);
const interval = resolveAiTimeRange({ date: context.tomorrowDate, from: '13:00', to: '16:00' });
```

`systemTimeSection` se při A-11 připojí k existujícímu systémovému promptu.
`interval` obsahuje validované `startsAt` / `endsAt` v UTC; použije se při
sestavení argumentů příslušného nástroje, který ověřuje celý svůj shared kontrakt.
Výběr konkrétního data z rozhovoru a volání modelu nejsou součástí tohoto helperu.

## Pravidla

- Čas přichází explicitně od volajícího, nesnímá se při importu modulu.
- Dnes, zítra a pondělí až neděle aktuálního týdne vycházejí z `Europe/Prague`,
  nezávisle na časové zóně procesu. Hranice týdne jsou kalendářní data včetně.
- Datum zítra je následující místní kalendářní den, nikoliv okamžik za 24 hodin.
- Nejednoznačné „ve středu“ / „příští středu“ a chybějící čas či délka vyžadují
  upřesnění; prompt stanoví pravidlo, nevynucuje však sám chování živého modelu.
- `resolveAiTimeRange` přijímá pouze `{ date: 'YYYY-MM-DD', from: 'HH:mm', to: 'HH:mm' }`.
  Odmítá neznámá pole, neplatná data, nesprávné časy a nulový či obrácený interval.
- Pro převod se znovu používají `parsePragueInput` a `TimeRangeSchema` ze shared.
  Neexistující a dvojznačná hodina při změně času se odmítají, neposouvají.
- Helper podporuje výslovně jednodenní interval. Půlnoc nepřidává automaticky;
  termín přes více dní potřebuje samostatně upřesněná data a budoucí rozšíření.
- Interval je `[začátek, konec)`. Ověřený časový rozsah neprokazuje dostupnost
  místnosti, oprávnění ani vytvoření rezervace. To ověřují existující služby.

## Ověření a stav

`pnpm --filter @eventos/api test -- src/modules/ai/ai-time.spec.ts` testuje pevný
clock, český den, UTC/místní půlnoc, hranice týdne, měsíce a roku, přestupný rok,
obě změny času, prompt obnovený po půlnoci a neplatné či neúplné vstupy.

Jde o samostatný mezikrok `Refs #36`. Chat endpoint dál vrací 501 a prompt ještě
není připojený k agentovi. Celý WP-A-13 lze dokončit až po propojení s A-11,
ověření překladu českých dotazů a shody se skutečným API. Zde se nemění API
kontrakty, DB schéma ani stav dokončení backlogu a nepřebírá se provider z PR #79.
