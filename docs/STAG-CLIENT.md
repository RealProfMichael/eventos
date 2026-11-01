# Klient UHK STAG (WP-I-01)

`StagClient` je sdílená čtecí HTTP vrstva pro budoucí importéry I-02/I-03. Nest ji exportuje z `StagSyncModule`; importér si ji nechá předat konstruktorem. Klient nepoužívá přihlašovací údaje ani databázi. Admin synchronizace a cron zůstávají I-04.

## Rozhraní

```ts
const buildings = await client.getBuildings();
const rooms = await client.getRooms('J');
const schedule = await client.getRoomSchedule({ buildingCode: 'J', roomCode: 'J8', year: '2026' });
```

Každý výsledek obsahuje `items` a `fetchedAt: Date`, skutečný čas úspěšného stažení. Cache zachovává tento čas a vrací každému volajícímu vlastní kopii. Při výpadku nevrací prošlá data jako náhradní úspěch. Změna roku nebo místnosti je jiný klíč cache.

`year` je povinný počáteční rok akademického roku: `2026`, nikoli `2026/27`. Rozvrh nemá filtr semestru ani pouze budoucích akcí. Posílá `vsechnyAkce=true`, `vsechnyCasyKonani=true`, `jenRozvrhoveAkce=false`, `jenBudouciAkce=false`, aby nevynechal R/J/Z/G/B. Parametry jsou ověřené v [UHK WADL](https://stagws.uhk.cz/ws/services/rest2/rozvrhy?_wadl) a jejich význam v [popisu služby](https://stagws.uhk.cz/ws/web?addr=%2Fservices%2Frest2%2Frozvrhy&pp_locale=cs&pp_page=serviceList&pp_reqType=render&selectedTyp=REST). `vsechnyAkce=true` zahrnuje i zrušené akce, aby importér mohl správně zpracovat `nekonaSe`.

Živé čtení J/J8 dne 19. 10. 2026 odhalilo navíc druh B (`typAkce=Blokace`), který původní semestrální fixtures neobsahují. Klient jej zachová; I-03 jej nesmí odfiltrovat. Zkrácený regresní vzorek je v `fixtures/stag/edge-cases/room-block.json`.

Schémata v `stag.schemas.ts` validují celý podklad před předáním importéru, zachovají další pole a nullable externí ID. Kontroluje se také příslušnost budovy/místnosti/roku. Chybějící obal odpovědi, neplatné typy či neznámý druh obsazenosti znamenají chybu, nikoli prázdný rozvrh. HTTP 204 je podle [STAG REST2 dokumentace](https://www.is-stag.zcu.cz/napoveda/web-services/ws_standardy.html) úspěšný prázdný výsledek.

**Úspěšné čtení není ověřené pokrytí rozvrhu.** I-03 musí provést materializaci a atomický zápis pod zámkem, vyřešit aliasy s I-02 a teprve potom uložit LIVE pokrytí podle [DOMAIN](DOMAIN.md). Samotný `fetchedAt` neurčuje `coveredFrom/coveredTo`. Prázdný seznam ani HTTP 204 neopravňují označit neznámou místnost za volnou.

## Nastavení a chování při chybě

| Nastavení                | Výchozí hodnota                           | Význam                                                        |
| ------------------------ | ----------------------------------------- | ------------------------------------------------------------- |
| `STAG_BASE_URL`          | `https://stagws.uhk.cz/ws/services/rest2` | HTTP(S) základ bez hesla, query a fragmentu                   |
| `STAG_HTTP_TIMEOUT_MS`   | 10000                                     | Limit jednoho pokusu včetně čtení těla, ne čekání ve frontě   |
| `STAG_HTTP_MAX_ATTEMPTS` | 3                                         | Celkový počet pokusů včetně prvního                           |
| `STAG_HTTP_CONCURRENCY`  | 4                                         | Společný limit aktivních HTTP požadavků včetně čtení odpovědi |
| `STAG_CACHE_TTL_MS`      | 60000                                     | Krátká cache, `0` ji vypne                                    |

Cache má nejvýše 32 položek (LRU). Současná totožná volání sdílejí jeden HTTP požadavek. Odpověď má limit 8 MiB i bez `Content-Length`. Neplatná konfigurace se odmítne při sestavení klienta, síťové požadavky začínají až voláním jeho metod.

Opakuje se síťová chyba, timeout a HTTP 408/429/500/502/503/504. Prodlevy jsou 250 a 500 ms. Platné `Retry-After` má přednost; čekání delší než 10 sekund skončí chybou, klient nezačne opakovat předčasně. Během prodlevy se uvolní místo pro jiný požadavek. HTTP 401/403/404, přesměrování, neplatný JSON, schema a příliš velká odpověď se neopakují. Chyby `StagClientError` nesou kód, endpoint a případný HTTP status, bez těla odpovědi a osobních údajů.

## Ověření bez zápisu do DB

```sh
pnpm build
pnpm stag:probe -- --year 2026 --building J --room J8
```

Probe čte stejného klienta a konfiguraci jako Nest, načte číselník, místnosti budovy a rozvrh vybrané místnosti. Vypíše počty, druhy obsazenosti a časy stažení, nikoli osobní rozvrhová data. Potřebuje internet; nestahuje se automaticky při CI ani spuštění API. Neprovádí synchronizaci do DB a nemění označení FIXTURE/LIVE. Neexistující místnost nebo chyba některého čtení vede na nenulový exit code.

`pnpm check` běží offline vůči STAG. Testy validují všech 315 místností a 382 položek uložených rozvrhů, chybný podklad, kontext místnosti/roku, retry/backoff, Retry-After, timeout, souběh a cache. Lokální HTTP server navíc ověřuje skutečný transport `fetch`; veřejný STAG není závislostí CI. `pnpm test:integration` kontroluje i sestavení a start API s novým Nest providerem nad izolovanou testovací databází.
