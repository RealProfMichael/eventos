# Integrační ověření WP-Q-02

Testy používají skutečné HTTP a izolovanou PostgreSQL 17 databázi, bez mock odpovědí, STAG a LLM. Společný runner aplikuje migrace a spustí seed dvakrát. Vyžaduje `TEST_DATABASE_URL` s názvem DB končícím `_test`; pro výběr databáze ignoruje běžnou `DATABASE_URL`. API běží na dynamickém lokálním portu a po skončení se ukončí.

## Ověřitelné nyní

```powershell
$env:TEST_DATABASE_URL = 'postgresql://eventos:eventos@localhost:55434/eventos_q02_test?schema=public'
pnpm build
pnpm test:integration
```

Postup přípravy PostgreSQL je v [infrastruktuře](../../docs/05-infrastructure/README.md#integrační-testy). Používej vlastní testovací DB: seed mění demo účty a katalog. Nepouštěj nad toutéž DB více runnerů současně.

`q02-storage.mjs` rozšiřuje existující migrace/seed/auth/RBAC/availability/MCP ověření, které se spouští i v CI:

- Dva souběžné skutečné SQL inserty pro PENDING/PENDING, CONFIRMED/CONFIRMED a PENDING/CONFIRMED: právě jeden vítěz, poražený skončí exclusion chybou nebo PostgreSQL deadlockem `40P01`. Po dokončení obou operací se odmítnutý insert zopakuje a musí selhat konkrétně na `Reservation_no_active_overlap`; v DB musí zůstat právě jedna aktivní rezervace. Obě události jsou odlišné, místnost a termín stejné. PostgreSQL při [deadlocku ukončí jednu transakci](https://www.postgresql.org/docs/17/explicit-locking.html#LOCKING-DEADLOCKS). Tento DB test nezmírňuje HTTP přijetí: tam jsou nadále požadovány 201/409 a neošetřený deadlock služby neprojde.
- Dva souběžné inserty stejné `(eventId,userId)`: právě jeden řádek a skutečná chyba unique constraintu `P2002`. Toto **není** test posledního místa ani implementace kapacitní služby.
- Pozdní chyba jedinečnosti v transakci vrátí zpět dřívější rezervaci i audit. Původní přihláška zůstane.
- Privátní DRAFT s rezervací a sentinel daty v popisu, poznámce a auditu: skutečná obsazenost, hledání i konflikty nesmějí vrátit tato data ani ID akce. Zrušené a zamítnuté rezervace se nezahrnují do obsazenosti. Kontrolují se všechny čtyři role, včetně vlastníka a admina, protože tyto čtecí endpointy vracejí společný redigovaný pohled.
- Neoprávněné ignorování cizí rezervace má stejnou 404 jako chybějící ID. Ověřuje se cizí organizátor, člen a správce, nikoli jen nepřihlášený přístup.

Každý běh používá vlastní UUID budovu, místnosti a šest vlastních uživatelů přihlášených přes HTTP. Testy nemění role seedovaných účtů. Všechny souběžné operace se dokončí před úklidem; `finally` uklidí vlastní data v transakci i při selhání aserce. Počítá také s entitami vytvořenými přes HTTP, jejichž ID se kvůli chybě nepodařilo zachytit z odpovědi.

## Přísné HTTP přijetí po implementaci závislostí

```powershell
pnpm test:integration:q02
```

Tento příkaz používá stejné bezpečnostní podmínky, migrace, dvojí seed a běžící API. Spouští `q02-http.mjs` odděleně od starších kontrol, které zatím očekávají 501. Neslouží jako náhrada zeleného běžného integračního běhu.

Připravené aserce vyžadují skutečné výsledky:

1. B-13: dvě souběžné HTTP rezervace různých organizátorů do stejné místnosti/termínu. Právě jedna 201 a jedna 409; DB obsahuje jen vítěze. Podle `requiresApproval` vznikne CONFIRMED nebo PENDING. Zrušení uvolní prostor pro poraženou žádost. Anonymní požadavek má 401, MEMBER 403, cizí DRAFT se maskuje 404 a neplatný interval má 400; nesmí vzniknout zápis.
2. B-14: dvě současné přihlášky různých členů na poslední místo vytvoří přesně REGISTERED a WAITLISTED, shodně v odpovědích i DB. Ověřuje se explicitní `capacityLimit` i fallback na `expectedAttendees`. Odhlášení vítěze musí povýšit čekajícího. Souběžné přihlášení stejného uživatele nesmí vytvořit dva řádky; připouští se idempotence nebo řízená 409.
3. Cizí DRAFT nesmí být vidět v seznamu ani detailu, ani uživateli s předchozí přihláškou či správci. Úplné přihlášky a audit nesmějí uniknout, zakázané pokusy nesmějí změnit uložená data. Vlastník/admin tvoří pozitivní kontrolu přístupu k detailu a historii, aby pouhé blokování všech uživatelů neprošlo.

Datum přípravy se nefixuje na rok 2026: termíny jsou vždy budoucí a celá doba má explicitní fixture pokrytí. DB zápisy v přípravě vytvářejí pouze vstupní stav; testované rezervace, přihlášky, rušení a čtení jdou přes skutečné API. Testy nekopírují budoucí business logiku do vlastní kapacitní služby.

**Současné omezení:** B-13 (#25) a B-14 (#26) na masteru vracejí 501. Přísný běh proto nyní správně skončí nenulovým kódem s konkrétní chybou chybějící závislosti. Zbytek přísné HTTP sady dosud nelze ověřit; nejde o zelené dokončení rezervací či přihlášek. Detail/seznam DRAFT navíc potřebuje B-12 a endpoint historie B-24. Před přijetím Q-02 musí být ověřena i tato soukromá čtení.

Q-02 zůstává `planned`, závislosti se neodstraňují a mezikrok používá `Refs`, nikoli `Closes`. Po implementaci závislostí spusť oba příkazy na přesném headu, uprav starší očekávání placeholderů podle přijatých služeb a přidej přísný příkaz do CI. Případnou změnu kontraktu nejprve dohodni; tato sada kontrakty, migrace ani produktový kód nemění.
