# ADR-002: Souběh a konzistence zápisů

**Stav:** navrženo 2026-10-16 (zachycuje pravidla závazná v [DOMAIN](../DOMAIN.md); k odsouhlasení týmem)

## Kontext

Rezervace, přihlášky a synchronizace se mohou dít současně. Dvě žádosti o stejnou místnost ve stejný čas nebo dvě poslední přihlášky nesmí obě uspět. Zároveň musí každá změna mít audit a při selhání se nesmí zachovat nic napůl.

## Rozhodnutí

1. **Transakční zámky** na úrovni transakce, pojmenované podle entity: `event:<id>`, `room:<id>`. Rezervace zamyká akci i místnost, přihlášky akci, synchronizace místnost. Po zamčení se data **načtou znovu** a teprve pak se ověřují konflikty. Zámky se berou ve **stálém pořadí** (event, pak room), aby nevznikaly deadlocky.
2. **PostgreSQL exclusion constraint** nad intervalem rezervace (PENDING i CONFIRMED) jako poslední pojistka. Porušení se mapuje na srozumitelnou **409**.
3. **Audit ve stejné transakci** jako změna (`AuditService.record(tx, actor, změna)`), nikoli v posluchači události.
4. **Kontrolní služba přijímá existující transakci** (`availability` check), takže se zápisy ověřují nad stejným snapshotem pod zámkem. Samotný check nic nerezervuje.
5. **Při selhání zůstává původní stav** (změna rezervace, přesun, zrušení akce). Zrušení akce zavře registrace, zruší rezervaci a přihlášky a vytvoří audit v jedné transakci.
6. Synchronizace STAG zamyká po místnosti a **nemaže lokální rezervace**.

## Alternativy

- **Pouze optimistická kontrola bez zámků:** nezabrání souběhu dvou současných zápisů.
- **Mutex v paměti procesu:** nefunguje při více instancích a po restartu.
- **Serializable izolace všude:** složitější opakování a horší výkon, a pořád potřebujeme srozumitelnou chybu.

## Důsledky

- + souběh je ošetřen na úrovni DB, ne jen v aplikaci
- + stejný mechanismus pro rezervace, přihlášky i AI potvrzení
- − služby musí důsledně dodržet pořadí zámků a předávat `tx`
- − integrační testy musí pokrýt **dvě současné rezervace** a **dvě poslední přihlášky** (Q-02)
