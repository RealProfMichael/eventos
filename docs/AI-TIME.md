# Časový kontext AI (mezikrok WP-A-13)

Čisté funkce v `packages/ai-core/src/time-context.ts` vytvářejí časovou část
asistenta. Backendový vstup `apps/api/src/modules/ai/ai-time.ts` je kompatibilní
reexport. Samotné funkce nepotřebují provider, API klíč, databázi ani MCP.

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

`systemTimeSection` je připojená ke společnému systémovému promptu A-11.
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

Časový kontext je nyní připojený k [HTTP agentovi](AI-AGENT.md); jeho lokální
nástroj `resolve_local_time` používá stejnou validaci. Vybrané české dotazy prošly
[živým ověřením](AI-LIVE-VERIFICATION.md), včetně upřesnění středy a shody s REST.
Celý WP-A-13 čeká na přijetí společně s A-11 a review. Automatické testy s řízeným
modelem nejsou důkazem chování živého modelu.
