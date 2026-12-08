# Živý katalog STAG (WP-I-02)

Základ WP-I-01 byl přijat v [PR #75](https://github.com/RealProfMichael/eventos/pull/75). Katalog WP-I-02 v [PR #76](https://github.com/RealProfMichael/eventos/pull/76) je propojený s aktuálním `master` a čeká na samostatné review kolegou. Import rozvrhů a LIVE pokrytí řeší I-03, admin endpointy/cron a evidence běhů I-04.

## Spuštění

```sh
pnpm build
pnpm stag:catalog -- --buildings J
pnpm stag:catalog -- --buildings J --apply
```

První příkaz katalogu je náhled bez databáze. Ukáže název budovy, čas stažení a počty místností. `potentiallyEligible` znamená splnění pravidel vstupu; konečná kontrola aliasů proti celé DB proběhne při zápisu. Před zápisem spusť `pnpm db:deploy` a `pnpm db:generate`. Samotný `--apply` migrace nespouští; vyžaduje připravené schéma a `DATABASE_URL` v prostředí nebo `apps/api/.env`. Více budov zadej například `--buildings A,J,S`; jiné budovy se nedeaktivují. Stejnou službu mohou budoucí admin operace volat přes `StagSyncService.syncCatalog(codes)`.

## Co se ukládá

- Budova má skutečný název z číselníku BUDOVA, adresu a souřadnice z podkladu místností. Prázdný seznam místností nesmaže známou adresu budovy.
- Identita místnosti v DB zůstává `(buildingId, code)`. Aktualizují se typ, kapacita, podlaží, pracoviště, poznámka, vybavení odvozené z textu, schvalování a čas skutečného stažení. Nevymýšlíme vybavení, které ve zdroji není.
- Ukládají se i kanceláře a vyřazené prostory. Současný katalogový endpoint vrací aktivní místnosti; neaktivní záznamy zůstávají pro historii a přímý detail.

### Pravidlo EventOS pro aktivní prostor

Aktivní je platná učebna nebo laboratoř (`typCiselne=U/L`) ze společného fondu (`spolecnyFond=ano`), s kladnou kapacitou a známou jednoznačnou externí identitou. Kanceláře, omezené typy UO/LO, výzkumné a neznámé typy se automaticky nenabízejí. Neznámá veřejnost, kapacita či identita také neznamenají souhlas s plánováním. Platnost Od/Do je v pražských kalendářních dnech včetně posledního dne.

Hranice se uchovávají v `Room.validFrom/validTo` jako UTC interval s výlučným koncem. `scheduleCoverage` podle nich ořízne období rozvrhu: místnost se nesmí nabídnout pro termín po konci platnosti ani s čerstvým rozvrhem. Převod respektuje i 23/25hodinové pražské dny. Nová aditivní migrace zachová původní záznamy, jejich null hranice dosavadní chování nemění. Aktualizace kolegů: `pnpm db:deploy`, potom `pnpm db:generate`.

Je to konzervativní pravidlo prototypu EventOS, **nikoli doklad oficiálního oprávnění rezervovat univerzitní místnost**. STAG definuje [společný fond](https://www.is-stag.zcu.cz/napoveda/win-klient/modul_RA_CI0120.html) jako prostory nesvěřené jednomu pracovišti, použitelné pro výuku a zkoušení. Nevyvozujeme z něj komerční pronájem ani zápis rezervace do STAG. Úpravu této politiky má tým provést jako vědomou změnu pravidel.

### Aliasy a zachování historie

Externí `identifikatorMistnost` není unikátní. Import hledá shody i v jiných budovách a u místností LOCAL. Všechny dotčené nejednoznačné reprezentace STAG deaktivuje a zneplatní jejich pokrytí; automaticky je neslučuje. Lokální záznamy nepřepisuje. Nesouvisející aliasy mimo importovaný rozsah zůstávají nedotčené.

Místnost zmizelá z načteného katalogu zůstane v DB se stejným ID, ale bude neaktivní a bez pokrytí. Její externí identita se zachová: její dosavadní rezervace a blokace nesmějí být obejity tím, že se stejný fyzický prostor objeví pod jiným kódem. Taková nejednoznačnost zůstane zablokovaná do výslovného vyřešení identity. Změna externí identity místnosti s budoucí PENDING/CONFIRMED rezervací nebo blokací se odmítne (`IDENTITY_IN_USE`).

## Konzistence a chyby

Všechny HTTP odpovědi se načtou a ověří před začátkem transakce. Neznámá budova, duplicitní kódy, neplatné období nebo souřadnice vedou k chybě. Import nejprve zamkne `catalog:stag`, potom existující STAG místnosti přes společný `room:<id>` helper; pod zámky znovu načte stav. Vybrané budovy se zapíší atomicky, při HTTP/DB chybě se nepublikuje částečná změna. Stejné zámky musejí používat další autoři zápisů a změn identit. Seed se současně s importem nepouští.

Starší snapshot nepřepíše novější katalog (`STALE_SNAPSHOT`). `Building.catalogSyncedAt` eviduje poslední přijatý snapshot i u budovy bez místností; uloží se ve stejné transakci jako katalog a při chybě se také vrátí zpět. Nová aditivní migrace ho u existujících STAG budov doplní z nejnovějšího známého `Room.lastSyncedAt`. Kontrola časů místností zůstává také zachovaná. Oba časy pocházejí ze skutečného stažení klienta, ne z načtení cache. Kolize s budovou LOCAL nebo se stejně pojmenovanou místností LOCAL se odmítne (`LOCAL_COLLISION`).

Import nemaže rezervace, akce, přihlášky, lokální blokace, rozvrhové položky ani výskyty. Stávající jednoznačné aktivní místnosti zachovají své pokrytí; změna identity či deaktivace je zneplatní. **Živý katalog nevytváří LIVE pokrytí rozvrhu.** Dostupnost dál vyžaduje I-03 a společná pravidla [DOMAIN](DOMAIN.md).

Výsledek `rooms/activeRooms/inactiveRooms` se vztahuje k načteným místnostem. `missingRooms` je počet starších záznamů STAG chybějících v daném snapshotu, nikoli počet právě smazaných řádků. `ambiguousRooms` zahrnuje i související aliasy mimo vybrané budovy. Opakování zachová ID a počty entit.

Správce systému může v **Administraci → Správa místností** vyřadit místnost z nabídky nebo nastavit vlastní schvalovací pravidlo. `Room.archivedAt` a `Room.approvalOverride` jsou místní nastavení a import je zachová. Vyřazení respektují web, API i asistent. Rozvrh a historie zůstávají na přímém odkazu. Ukončení vyřazení obnoví nabídku pouze tehdy, pokud je místnost zároveň aktivní podle katalogu.

## Ověření

`pnpm check` ověřuje také konzervativní politiku a platnost přes pražskou půlnoc. `pnpm test:integration` navíc používá lokální HTTP server a skutečnou PostgreSQL databázi: opakovaný import, veřejný katalog přes API, odmítnutí anonymního přístupu, neověřenou dostupnost, lokální data, aliasy včetně zmizelého kódu s rezervací, starší snapshot, souběh a rollback po vynucené chybě uprostřed zápisu. Testy nepotřebují veřejný STAG a své dočasné objekty uklidí.
