# Rezervace přes skutečné API (WP-B-13)

Implementace navazuje na přijaté B-12 / [#80](https://github.com/RealProfMichael/eventos/pull/80).
Skutečný HTTP tok vytvoření akce → rezervace → publikace → otevření přihlášek →
zrušení rezervace je součástí povinné integrace. Přijetí B-13 ještě vyžaduje
nezávislé review aktuální revize. Není to dokončený průvodce FE-11 ani přihláška B-14.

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

## Změna rezervace a alternativy (WP-B-21)

`PATCH /api/reservations/{id}` (HTTP 200) mění místnost, začátek, konec nebo poznámku.
Smí vlastník akce s rolí ORGANIZER/SPACE_MANAGER a ADMIN; MEMBER má 403, cizí
a neexistující ID stejnou 404. Měnit lze jen PENDING/CONFIRMED rezervaci, která ještě
nezačala, a akci, která není zrušená ani dokončená (jinak 409). Lze poslat jen jednu
hranici; validuje se výsledný interval (400 při začátku po konci).

Přesun (jiná místnost nebo čas) běží pod zámky akce, původní i nové místnosti a
používá stejnou kontrolu jako vytvoření: kapacita včetně REGISTERED účastníků, pokrytí,
výuka, rezervace a blokace. Vlastní rezervace se nepočítá (`ignoreReservationId`), takže
posun o kus překrývající sám sebe projde. Konflikt vrací 409 a nic nemění; `details`
odpovídá `ReservationChangeConflictSchema`: `conflicts` a nově ověřené `alternatives` pro
původní rezervaci (UC5, krok 6a), takže klient může hned nabídnout jinou možnost. Přesun je nová žádost: stav se určí podle `requiresApproval` cílové místnosti
(PENDING/CONFIRMED) a dřívější rozhodnutí správce se maže. Stejně jako vytvoření a
zrušení přesun zavře přihlašování. Změna jen poznámky dostupnost neověřuje a stav nemění.
Požadavek beze skutečné změny vrátí stávající záznam bez auditu a události. Každá změna
zapíše audit `changed` (before/after) a po commitu emituje `reservation.changed`.

`GET /api/reservations/{id}/alternatives` (HTTP 200) vrací pole
`{ room, startsAt, endsAt, reasons }` pro aktivní budoucí rezervaci (jinak 409):

1. až 5 jiných místností ve stejném čase, seřazených stejně jako vyhledávání
   (kapacita pro max(expectedAttendees, capacityLimit, REGISTERED), ověřené pokrytí);
2. až 3 jiné časy ve stejné místnosti, ±7 dní kolem původního začátku, jen v budoucnu,
   v pokrytém období a v denní době 7–21 h pražského času. Na každém dni se míří na
   stejnou hodinu jako původní rezervace; vlastní rezervace se jako obsazenost nepočítá.
   Pokud ta hodina kvůli změně času v daný den neexistuje nebo nastane dvakrát, použije
   se začátek volného úseku.

Alternativy vidí vlastník, ADMIN a SPACE_MANAGER (řeší výpadky i u cizích akcí; dostane
jen místnosti a časy). Ostatní 404. Nabídka není rezervace: zvolený termín se potvrzuje
přes PATCH, který znovu ověří aktuální stav. Mock implementuje stejná pravidla nad
společnými daty a sdílenou logikou výběru termínů z `@eventos/shared`.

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
Formulář, rozhodování a notifikace zůstávají navazujícím balíčkům; přesun popisuje sekce B-21.
Mock nevolá skutečné API a jeho paměť není produkční databáze.
