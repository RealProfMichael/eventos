# Nasazení

> **Stav: lokální profil `full` existuje.** Obrazy API, webu a MCP a jeden příkaz `pnpm stack:up` jsou v repozitáři. Účet na Render nebo Railway tento balíček nezakládá; níže je volitelný postup, jak ty samé obrazy nasadit.

## 1. Co existuje dnes

| Oblast              | Stav                                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Build               | `pnpm build` (Turborepo) sestaví všechny balíčky; API se spouští z `apps/api` příkazem `node dist/main.js` (tak ho spouští i integrační test) |
| CI                  | GitHub Actions: `pnpm check` a `pnpm test:integration` nad PostgreSQL 17 (bez nasazení, tedy bez CD)                                          |
| Migrace             | `pnpm db:deploy` aplikuje uložené migrace; je bezpečný i opakovaně                                                                            |
| Docker              | vývojová infrastruktura a profil `full` (API, web, MCP), viz [docker.md](docker.md)                                                           |
| Kontrola zdraví API | veřejný `GET /api/health` (bez tokenu); při chybě DB vrací také HTTP 200, viz sekce 6                                                         |

## 2. Cílová topologie (návrh)

```mermaid
flowchart LR
  U["Uživatel"] -->|HTTPS| P["Reverzní proxy / hosting<br/>TLS, přesměrování"]
  P -->|"statické soubory"| W["Web SPA<br/>build apps/web"]
  P -->|"/api"| A["REST API<br/>node dist/main.js"]
  X["Externí MCP klient"] -->|"HTTPS, Bearer"| M["MCP server<br/>HTTP režim, port 3001"]
  M -->|REST| A
  A --> D[("PostgreSQL 17<br/>zálohované")]
  A -->|SMTP| S["Poštovní služba"]
  A -->|"dotazy agenta"| L["Poskytovatel LLM"]
  A -->|synchronizace| T["UHK STAG"]
```

- **Web** je statický build s `VITE_USE_MOCKS=false`. V profilu `full` nginx servíruje soubory a stejný původ proxyuje `/api` na `API_UPSTREAM` (výchozí kontejner `api`), takže prohlížeč nepotřebuje absolutní adresu backendu. Limit těla je 2 MiB, nad aplikační hranicí souboru 1 MiB.
- **API** drží i plánovanou synchronizaci (`STAG_SYNC_CRON`) a paměťový event bus. Dokud B-23 nezavede perzistentní doručení, doporučuje se **jediná instance API** (jinak by se cron spouštěl vícekrát a události by nebyly sdílené mezi instancemi).
- **MCP** používá v HTTP režimu Bearer token každého uživatele (A-22). Nikdy se neprovozuje s demo přihlášením.
- **Mailpit a Adminer se v produkci nenasazují.** Místo Mailpitu je nutná skutečná poštovní služba.

## 3. Proměnné v produkci

Použij stejné názvy jako v [environments.md](environments.md), ale s vlastními hodnotami:

- `DATABASE_URL`: vlastní databáze a uživatel s minimálními právy, nikoli `eventos/eventos`;
- `JWT_SECRET`: nový dlouhý náhodný řetězec (nikdy `dev-secret-change-me`), `JWT_EXPIRES_IN` zvolit podle rizika;
- `WEB_ORIGIN`: skutečná adresa webu (CORS povolí jen ji);
- `SMTP_HOST`, `SMTP_PORT`, `MAIL_FROM` a přihlašovací údaje poštovní služby;
- `GOOGLE_GENERATIVE_AI_API_KEY` jen na backendu, `AI_PROVIDER` a `AI_MODEL` podle výsledku A-01;
- `STAG_BASE_URL`, `STAG_SYNC_CRON`, `STAG_SEMESTER`;
- `MCP_URL`, `MCP_PORT`.

Tajné hodnoty patří do správce tajemství hostingu, ne do gitu a ne do image.

## 4. Postup nasazení (návrh)

1. **Záloha databáze** před každým nasazením, které mění schéma ([backup.md](backup.md)).
2. **Build** z uzamčených závislostí: `pnpm install --frozen-lockfile`, `pnpm build`.
3. **Migrace:** `pnpm db:deploy` proti produkční databázi. Migrace jsou jen dopředné; existující migrace se nepřepisují. Druhá migrace vyžaduje rozšíření `btree_gist`, takže databázový uživatel musí mít právo ho vytvořit, nebo ho musí předem vytvořit správce.
4. **Start** API, MCP a nasazení statického webu.
5. **Ověření:** přihlášení, načtení katalogu, `POST /availability/search`, čtení stavu synchronizace (viz UC10) a kontrola, že nikde nejsou demo účty.
6. **První synchronizace STAG**, aby místnosti měly ověřené pokrytí (bez ní je dostupnost neověřená).

**Nikdy v produkci:** `pnpm db:seed` (vytváří demo účty s heslem `eventos123`), `pnpm db:reset`, `pnpm db:migrate` (je pro vývojáře), `docker compose down -v`.

## 5. Návrat a nouzová obnova

- Migrace nemají zpětný krok. Návrat po vadné migraci = **obnova databáze ze zálohy** a nasazení předchozí verze aplikace.
- Aplikace je bezstavová kromě databáze, takže návrat aplikace je výměna image nebo buildu.
- Po obnově starší zálohy je třeba znovu spustit synchronizaci (viz [backup.md](backup.md)).

## 6. Kontrola zdraví a provoz

- **Existující stav:** API má veřejný `GET /api/health` (`HealthController` v `apps/api/src/modules/health/health.module.ts`, zapojený v `AppModule`). Nevyžaduje token, provede `SELECT 1` přes Prisma a vrací `{ status: 'ok', db: true, time }`.
- **Omezení:** při chybě databáze vrací `{ status: 'degraded', db: false, time }` se stejným HTTP 200. Provozní kontrola proto musí číst tělo odpovědi, samotný kód 200 nedokazuje zdravou DB. Swagger (`/api/docs`) kontrolu dostupnosti databáze nenahrazuje.
- Profil `full` zdraví API posuzuje podle `db: true` v těle. HTTP kód zůstává 200 i při chybě databáze, jak je popsáno výše.
- Logy do standardního výstupu, bez hesel, tokenů a obsahu zpráv.
- Viditelnost `SyncRun` v admin UI (poslední běh, výsledek, pokrytí), viz UC10.

## 7. Volitelné hostování

Render nebo Railway mohou nasadit tři služby ze stejného `Dockerfile` (`target` `api`, `web`, `mcp`) a spravovanou PostgreSQL 17. Účet, region a tarif zůstávají na tom, kdo nasazuje; tento balíček je nezakládá.

1. Sestav `api` a nastav `DATABASE_URL`, vlastní `JWT_SECRET`, `WEB_ORIGIN` na veřejnou adresu webu a `MCP_URL` na interní adresu MCP. Startovní příkaz obrazu už aplikuje migrace.
2. Sestav `web`. Obraz bere upstream z `API_UPSTREAM` (výchozí `http://api:3000`, v Compose služba `api`). Při samostatném nasazení nastav `API_UPSTREAM` na interní adresu API, bez cesty. Nginx v obrazu má `client_max_body_size 2m`, tedy nad aplikační hranicí souboru 1 MiB, aby obálka multipart požadavku prošla a velikost souboru dál odmítlo API. Když web nenasazuješ tímto obrazem, reverzní proxy musí posílat `/api` na API beze změny cesty, vypnout bufferování kvůli SSE a nastavit limit těla nad 1 MiB.
3. Sestav `mcp` s `EVENTOS_API_URL` na interní API a `MCP_HOST=0.0.0.0`. Veřejný přístup k MCP nech jen přes HTTPS a Bearer token uživatele. Prohlížeč posílá hlavičku `Origin`. HTTP MCP ji přijme jen když přesně odpovídá loopbacku vázaného portu nebo položce v `MCP_ALLOWED_ORIGINS` (více původů odděl čárkou, například `https://eventos.example`). V lokálním profilu je výchozí `http://localhost:8088`. Klient, který `Origin` neposílá, tuto proměnnou nepotřebuje. Bez uvedeného veřejného původu prohlížeč dostane 403.
4. Mailpit, Adminer, demo `JWT_SECRET` a `pnpm db:seed` do tohoto nasazení nepatří.

Cena, limity a zálohy databáze u poskytovatele se doplní, až bude poskytovatel vybraný.

Ověření společného profilu po spojení s integrační větví spusť pod vlastním názvem projektu a vlastním svazkem, například `docker compose -p eventos-o01 --profile full up --build -d`, aby nesdílel data s jiným během. Kromě `/api/health`, úvodní stránky a `/health` MCP tehdy ověř nahrání obrázku těsně pod 1 MiB, start chatu s nastaveným `MCP_URL` a obnovu hesla přes lokální SMTP. Na revizi proti současnému masteru tyto tři scénáře v obraze ještě nejsou.
