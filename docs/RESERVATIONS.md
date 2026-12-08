# Rezervace přes skutečné API (WP-B-13)

Rezervace vzniká z průvodce při založení akce nebo jako náhrada u existující akce. Automatizovaný HTTP scénář ověřuje vytvoření, schválení, publikaci, přihlášky, přesun a uvolnění prostoru.

## Co funguje

- `GET /api/reservations`: HTTP 200, pole `Reservation[]`, existující filtry
  `eventId`, `status`, `mine=true/false`. Odpověď je stabilně řazená podle začátku a ID.
- `POST /api/reservations`: HTTP 201, nová rezervace existující akce. Tělo obsahuje
  `eventId`, `roomId`, UTC `startsAt/endsAt`, volitelně `note`. Identitu žadatele,
  stav ani typ auditního aktéra klient neurčuje.
- `POST /api/reservations/{id}/cancel`: HTTP 201, zrušená rezervace. Opakování vrátí
  stejný záznam bez další změny, auditu nebo události.

Vytvoření a zrušení smí vlastník s rolí ORGANIZER/SPACE_MANAGER nebo ADMIN.
Správce automaticky nemění cizí rezervace; jejich rozhodování je samostatné B-20.
MEMBER má na zápis 403. Vlastník po odebrání organizační role stále čte své záznamy.
Cizí a neexistující ID vracejí stejnou 404. ADMIN vidí všechny rezervace, při
`mine=true` jen své akce. Ostatní vždy pouze své akce i s `mine=false`.
Poznámky a historie rezervací se nezveřejňují pouhou účastí či čitelností akce;
obecnou obsazenost poskytuje oddělené API místností. Stav PENDING se označuje jako **Čeká na schválení** a nadále blokuje termín. Schvalovací fronta přístupná správci a adminovi vrací minimum údajů a příznak, zda mohou žádost schválit. Žadatel ani pořadatel vlastní žádost sám neschválí.

## Pravidla zápisu a souběh

Služba bere zámky `event:<id>` a `room:<id>` ve společném pořadí. Uvnitř transakce
znovu ověří vlastníka, stav akce, budoucí začátek, nejvýše jednu aktivní rezervaci
akce a kapacitu. `expectedAttendees`, případný `capacityLimit` i již REGISTERED
účastníci se musejí vejít; existující účastníci se neodsunují na čekací listinu.

`AvailabilityService.check(..., actor, tx)` používá stejný engine jako ruční
hledání: celý interval musí mít ověřené pokrytí; neaktivní prostor, výuka,
rezervace, blokace, malá kapacita či zastaralý LIVE rozvrh znamenají 409 s
`details.conflicts`. Prázdný neověřený rozvrh nikdy není volno. Interval je
`[začátek, konec)`, sousedící termíny jsou přípustné.

`requiresApproval=true` vede na PENDING, jinak CONFIRMED. Oba stavy blokují. Admin může u aktivního prostoru zvolit výchozí pravidlo, povinné schválení nebo automatické potvrzení bezkonfliktní žádosti. Změna pravidla platí pro následující žádosti a přesuny. Při vyřazení místnosti se kontrolují budoucí PENDING i CONFIRMED rezervace pod stejným zámkem místnosti.
Stejnou akci chrání zámek i před současnými žádostmi o různé místnosti. PostgreSQL
exclusion constraint zůstává poslední pojistkou; konkrétní konflikt a rozpoznaný
transakční souběh se mapují na 409. Nesouvisející DB/audit chyba se neschovává
za domnělý konflikt.

Vytvoření i zrušení zavře případné přihlašování; neotevírá ho automaticky ani
nová CONFIRMED rezervace. Zrušení prostoru není zrušením celé akce: účastníci
zůstávají zachovaní pro řešení náhrady. CANCELLED/COMPLETED akce se nemění,
zamítnuté a již skončené rezervace nelze dodatečně rušit. Při souběžném přesunu
rezervace mezi načtením a získáním zámků vrátí cancel 409 a vyžádá obnovu údajů.

Rezervace, zavření přihlašování a audit USER jsou jedna transakce. Typovaná
`reservation.created/cancelled` se emituje až po commitu se stabilním ID auditu.
Chyba posluchače nezmění úspěch databázového zápisu. Notifikace se ukládají
ve zdrojové transakci. SMTP a opakování popisuje [NOTIFICATIONS.md](NOTIFICATIONS.md).
Čtení historie a transakční zápis popisuje [AUDIT.md](AUDIT.md).

## Ověření a návaznosti

```sh
pnpm check
pnpm test:integration
pnpm test:integration:reservation-flow
```

Použij pouze vlastní `TEST_DATABASE_URL` končící `_test`, viz
[infrastruktura](05-infrastructure/README.md#integrační-testy). Běžná integrace
spouští i skutečné rezervační HTTP scénáře: role, vlastnictví, obě podoby souběhu,
schvalované prostory, kapacity, pokrytí, blokace/výuka, sousedící termíny,
opakované rušení a pozdní SQL selhání auditu při vytvoření i zrušení. DB setup
záměrně připravuje předpoklady jednotlivých okrajových scénářů v SQL.

Samostatný akceptační scénář vždy používá skutečné POST /events a POST /reservations,
ověří rezervaci v detailu akce, publikaci, otevření přihlašování a jeho opětovné zavření
při zrušení rezervace. Běží i v běžném CI; název `test:integration:reservation-flow`
zůstává pro cílené spuštění celé přísné sady. Chybějící B-12 se nesmí schovat SQL setupem.
Před integrací musí být dokončený `pnpm check` nebo alespoň aktuální build; runner
spouští sestavené API a sám aplikace nesestavuje.

Mock používá společné `event-data.ts` s přijatými event handlery. Akce vytvořená přes
POST /events je vidět rezervacím; rezervace je vidět v detailu akce, publikaci,
obsazenosti, hledání i kontrole konfliktů. Zrušení celé akce mění stejný rezervační záznam.
Ověřený HTTP mockový tok zahrnuje i blokaci a odmítnuté obnovení přihlášek.
Oddělené rezervační úložiště bylo nahrazeno tímto společným zdrojem.
Mock nevolá skutečné API a jeho paměť není produkční databáze.
