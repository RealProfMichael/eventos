# Rezervace přes skutečné API (WP-B-13)

Implementace je připravená jako závislý draft. Základ větve obsahuje opravu testů
[#92](https://github.com/RealProfMichael/eventos/pull/92); dokončení celého toku
čeká na přijetí B-12 / [#80](https://github.com/RealProfMichael/eventos/pull/80)
a novou kontrolu propojení. Není to dokončený průvodce FE-11 ani celé ruční demo.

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
obecnou obsazenost poskytuje oddělené redigované API místností. B-20 doplní
samostatný omezený přehled pro schvalovatele.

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

`requiresApproval=true` vede na PENDING, jinak CONFIRMED. Oba stavy blokují.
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
Chyba posluchače nezmění úspěch DB zápisu. Samotný paměťový bus nemá garanci
doručení po pádu; perzistentní notifikace/retry zůstávají B-23. Čtení historie
přes endpoint zůstává B-24; AI potvrzení a audit AI zůstávají A-21.

## Ověření a skutečná zbývající závislost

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
připravuje existující akce; **nevydává se za funkční POST /events**.

Poslední příkaz navíc vyžaduje skutečné HTTP vytvoření akce z B-12 a její rezervaci.
Dokud B-12 vrací 501, musí tato přísná kontrola selhat; nesmí se nahradit SQL
nebo prázdným přeskočením. Po přijetí B-12 je to jedna z podmínek dokončení B-13.
Zelená běžná integrace sama nedokládá dokončení závislosti.

Mock má stejný kontrakt a pravidla nad dočasnými ukázkovými koncepty
`reservation-demo-organizer`, `reservation-demo-manager` a `reservation-demo-member`.
Jeho rezervace sdílí obsazenost s mockovým hledáním a kontrolou konfliktů.
POST /events, formulář, rozhodování, přesun a notifikace se tímto neimplementují.
Mock nevolá skutečné API a jeho paměť není produkční databáze.
