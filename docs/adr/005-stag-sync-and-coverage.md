# ADR-005: Synchronizace STAG a pokrytí rozvrhu

**Stav:** navrženo 2026-10-16 (rozvádí bod 5 z [ADR-001](001-tech-stack.md); pravidla v [DOMAIN](../DOMAIN.md); k odsouhlasení týmem)

## Kontext

STAG je zdrojem budov, místností a rozvrhů, ale EventOS potřebuje rychlé a konzistentní dotazy nad obsazeností. Zastaralá nebo chybějící data nesmí vést k tvrzení, že je místnost volná.

## Rozhodnutí

1. **STAG se synchronizuje do vlastní DB.** Rozvrh se **materializuje na konkrétní výskyty** (`ScheduleOccurrence`) s identitou `sourceKey`.
2. **Pokrytí se eviduje po místnosti** (`coveredFrom`, `coveredTo`, `syncedAt`, `source`). Interval musí ležet celý uvnitř ověřeného období.
3. **Čerstvost:** LIVE data starší 24 hodin jsou neověřená. `FIXTURE` je přiznaný offline režim v daném období, nikoli aktuální stav univerzity.
4. **Místnost bez rozvrhu** může být v katalogu, ale **nelze ji označit jako volnou**. Hledání i rezervace vrátí `UNVERIFIED_SCHEDULE` s důvodem.
5. **Atomický import:** celý podklad se načte a zvaliduje **před** zápisem (HTTP mimo transakci). Každá místnost se nahrazuje pod zámkem `room:<id>`; zmizelé položky se odstraní a pokrytí se potvrdí až nakonec.
6. **Chyba importu nezveřejní částečná data.** Poslední úspěšná data se mohou použít jen do vypršení čerstvosti. Neznámé opakování je chyba importu, nesmí zmizet jako volno.
7. Záznam se zrušením `nekonaSe` se nematerializuje. Synchronizace **nemaže lokální rezervace**. EventOS do STAG nezapisuje.

## Alternativy

- **Dotaz do STAG při každém hledání:** pomalé, závislé na dostupnosti, nelze kombinovat s lokálními rezervacemi v jednom snapshotu.
- **Považovat chybějící rozvrh za volno:** nebezpečné, vede k dvojímu přidělení.

## Důsledky

- + rychlé a konzistentní dotazy, reprodukovatelné testy nad `fixtures/stag`
- + srozumitelné vysvětlení „proč nelze ověřit“
- − synchronizace je samostatný provozní proces (cron, `SyncRun`, ruční spuštění)
- − data mohou být neověřená; UI to musí vždy přiznat (včetně zdroje FIXTURE)
