# Spouštění a evidence synchronizace (WP-I-04)

**Katalogové závislosti #75/#76 jsou již přijaté; I-04 / #78 nyní čeká na I-03 / #77.** Cílová větev draftu zůstává `feat/wp-i-03-stag-schedules`, aby byl vidět pouze přírůstek I-04. Neslučovat do této pracovní větve. Až kolega schválí a přijme #77 do masteru, aktualizuje se základ I-04, PR se přesměruje na master a zopakuje CI i samostatné review. Lokální ukázka používá otestovanou větev a vlastní databázi.

Říjnové intervaly v příkladu níže ukazují převod přes změnu času. Nejsou důkazem současné dostupnosti; pro ni je třeba čerstvý import požadovaného období.

## Aktualizace a ruční spuštění

Po stažení větve spusť `pnpm install --frozen-lockfile`, `pnpm db:deploy`, `pnpm db:generate` a `pnpm build`. **Nová aditivní migrace přidává SyncRun.leaseExpiresAt a DB pojistku jednoho running běhu.** Starší nedokončené záznamy označí jako failed/INTERRUPTED_BEFORE_LEASE_MIGRATION, dokončené zachová. Původní migrace se nemění.

Ve skutečném API/Swaggeru (`/api/docs`) se přihlas adminem. `POST /api/admin/stag/sync` přijímá například:

```json
{
  "kind": "full",
  "buildingCodes": ["J"],
  "roomCodes": ["J8"],
  "from": "2026-10-20T22:00:00Z",
  "to": "2026-10-27T23:00:00Z"
}
```

Hranice jsou UTC; tento příklad odpovídá pražským půlnocím 21.–28. října s výlučným koncem. `kind` je `catalog`, `schedules` nebo `full` (výchozí). Budovy jsou explicitní, nejvýše 8; `roomCodes` je volitelný filtr nejvýše 64 kódů ve zvolených budovách. Bez něj se zpracují všechny jejich aktivní STAG místnosti, nejvýše 512. Filtr místností neomezuje katalog: ten se vždy obnovuje po celých budovách; u `catalog` proto není roomCodes přípustné. Obě časové hranice jsou povinné i u katalogového běhu, maximální interval je 92 × 24 hodin.

Odpověď **202 `{runId}` znamená přijetí práce na pozadí, ne úspěšný import**. `GET /api/admin/stag/runs?limit=20` vrací poslední běhy od nejnovějších (limit 1–100, výchozí 20). Oba endpointy i service vyžadují ADMIN; 401 = nepřihlášený, 403 = jiná role, 400 = neplatný vstup, 409 = jiná synchronizace už běží. Výsledky se po restartu neztratí.

## Výsledek a diagnostika

- `running`: běh má platné časově omezené vlastnictví v DB a může pokračovat.
- `success`: všechny požadované kroky uspěly. Katalogový běh nepotvrzuje rozvrhové LIVE pokrytí.
- `failed`: alespoň jeden krok selhal nebo byl běh přerušen. `stats.roomResults` rozlišuje úspěšné a neúspěšné místnosti, obsahuje počty položek/výskytů a diagnostické kódy. `stats.input`, `trigger` a `requestedById` dokládají zadání a způsob spuštění.

**Atomicita je po katalogu a jednotlivých místnostech, nikoli přes celý dlouhý běh.** Úspěšně importované místnosti zůstávají uložené, i když jiná místnost selže; celkový běh je potom failed/SOME_ROOMS_FAILED. Selhání místnosti neobnoví její starou čerstvost. Platí původní pravidla LIVE (24 hodin, přesné pokrytí) a [atomického importu](STAG-SCHEDULE.md). Po tvrdém pádu může přehled postupu končit posledním checkpointem; pravdivý stav konkrétního rozvrhu určují jeho uložené hranice a čas stažení.

`stats.affectedReservationIds` uvádí aktuálně zjištěné budoucí PENDING/CONFIRMED rezervace kolidující s uloženým rozvrhem, deaktivací nebo platností dotčených místností. Import rezervace nemaže ani automaticky nepřesouvá. Operativní řešení a notifikace navazují přes další balíčky; I-04 nedodává notifikační UI ani e-maily.

Chybové kódy neobsahují SQL, obsah odpovědi STAG, URL, tokeny ani hesla. Typické kódy: HTTP/TIMEOUT/INVALID_RESPONSE, ROOM_NOT_READY, CATALOG_CHANGED, STALE_SNAPSHOT, ROOM_SELECTION_NOT_READY a INTERRUPTED_LEASE_EXPIRED/INTERRUPTED_SHUTDOWN. Neznámá chyba se zobrazí jako IMPORT_FAILED.

## Automatické běhy

Automatika je **výchozí vypnutá**. Pro zapnutí nastav v API `.env` a restartuj aplikaci:

```dotenv
STAG_SYNC_ENABLED=true
STAG_SYNC_CRON="0 3 * * *"
STAG_SYNC_BUILDINGS=J
STAG_SYNC_DAYS=14
# Volitelně pro malou ukázku:
STAG_SYNC_ROOM_CODES=J8
```

Cron používá `Europe/Prague`, rozsah začíná dnešní pražskou půlnocí a končí za 1–60 kalendářních dní. Změna času nemění význam místního dne. Bez ROOM_CODES se obnoví všechny aktivní prostory budov. Neplatná zapnutá konfigurace odmítne start aplikace. Plánovač se registruje dynamicky až po načtení `.env` přes SchedulerRegistry/CronJob; jde o ekvivalent plánovaného @Cron(STAG_SYNC_CRON), který respektuje konfiguraci při startu. Ruční i automatický běh volají stejnou orchestrace a importéry.

## Souběh, přerušení a událost

DB dovolí jen jeden running běh orchestrace. Jeho lease platí 120 sekund a proces ji obnovuje každých 30 sekund. Import před katalogovými/room zámky zamkne řádek SyncRun a zkontroluje vlastnictví. Převzetí prošlé lease proto nemůže starému procesu dovolit následný zápis. HTTP je stále mimo transakce. Při přerušení se další běh může ujmout práce; přerušené položky se automaticky neoznačují za úspěšné ani se bez nového běhu nespouštějí znovu. Kontrola prošlých lease probíhá při novém startu a při údržbě každých 30 sekund.

Graceful shutdown zneplatní vlastní běhy a počká na jejich ukončení; Prisma odpojí DB až v pozdějším onApplicationShutdown. Tvrdé ukončení pokryje vypršení lease. Jednotlivé diagnostické CLI importy z I-02/I-03 mají vlastní resource zámky, ale **nevytvářejí SyncRun**; pro řízenou ukázku používej admin API a současně nepouštěj seed ani samostatné CLI importy.

Samostatné `stag:catalog --apply` a `stag:schedule --apply` nevstupují do orchestrace ani její ochrany jednoho běhu. Mohou proto běžet souběžně s admin/cron synchronizací. Společné katalogové a `room:<id>` zámky chrání databázové zápisy; starší podklad může po čekání skončit `STALE_SNAPSHOT`. Pro přehlednou diagnostiku používej jednu cestu spuštění a s dokončením běhu vyčkej před dalším ručním importem.

Katalog při nejednoznačné externí identitě deaktivuje jen reprezentace STAG. Záznamy LOCAL, včetně jejich aktivity, nepřepisuje; jejich identitu a dostupnost musí správce spravovat samostatně. Deaktivace STAG místnosti nemaže její rezervace. Samotný katalogový report neobsahuje seznam zasažených rezervací; až řízený běh I-04 ho doplní do `stats.affectedReservationIds`. Upozornění uživatelům stále vyžaduje navazující notifikační balíček.

Dokončení a podklad události `stag.sync.finished` se uloží **před emitováním**. `stats.eventPending` uchová potřebu odeslání při pádu nebo chybě posluchače; další údržba ho zopakuje. Událost má stabilní ID `stag-sync:<runId>`, obsahuje ID běhu, místností a dotčených rezervací. **Doručení se může opakovat; posluchači musí být idempotentní.** Posluchač má limit 5 sekund. Není to záruka SMTP doručení; tu řeší B-23. Událost po přerušeném běhu vychází z posledního uloženého checkpointu. Žádná doménová událost se neodvozuje z vrácené transakce.

## Ověření a mock

`pnpm check` kontroluje sdílený request/query kontrakt, role mocku, zapnutí/vypnutí a pražské hranice plánovače. Samostatný mock `apps/web/src/mocks/stag.ts` vrací 202 a následně failed/MOCK_NO_LIVE_IMPORT; nevyrábí LIVE pokrytí a nic nestahuje.

`pnpm test:integration` používá lokální STAG HTTP server a skutečné PostgreSQL/API. Ověřuje celý full běh, 401/403, 202 vs. dokončení, dva současné procesy a DB pojistku, prodloužení/převzetí lease, zákaz pozdního zápisu oběma importéry, částečné selhání se zachovanou čerstvostí neúspěšné místnosti, detekci dotčené rezervace bez jejího smazání, opakování události po chybě posluchače, skutečně zaregistrovaný cron callback a shutdown běhu během HTTP. CI veřejný STAG nepotřebuje.
