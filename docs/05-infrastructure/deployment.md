# Nasazení

> **Stav: Docker Compose je připravený; veřejné hostování není nakonfigurované.** O-01 dodává image API/web/MCP a lokální/privátní Compose profil `full`. Render ani Railway nebyly vybrány.

## 1. Co existuje dnes

| Oblast              | Stav                                                                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Build               | `pnpm build` (Turborepo) sestaví všechny balíčky; API se spouští z `apps/api` příkazem `node dist/main.js` (tak ho spouští i integrační test) |
| CI                  | GitHub Actions: `pnpm check` a `pnpm test:integration` nad PostgreSQL 17 (bez nasazení, tedy bez CD)                                          |
| Migrace             | `pnpm db:deploy` aplikuje uložené migrace; je bezpečný i opakovaně                                                                            |
| Docker              | image API/web/MCP a profil `full`; viz [docker.md](docker.md)                                                                                 |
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

- **Web** je statický Nginx build; `VITE_USE_MOCKS=false` a `/api` předává internímu API. Veřejná proxy/TLS doména patří před Compose službu webu.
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

## 4. Spuštění Docker Compose

Postup pro úplný stack a přehled proměnných je v [docker.md](docker.md). API aplikuje uložené migrace při startu přes `prisma migrate deploy`. Před prvním spuštěním produkčního prostředí nastav vlastní databázi, `JWT_SECRET`, CORS origin a SMTP; Compose výchozí hodnoty slouží jen lokálnímu vývoji. Compose není samo o sobě veřejné nasazení, protože TLS, doména, externí databáze a správa tajemství nejsou nakonfigurované.

## 5. Postup veřejného nasazení (zatím návrh)

1. **Záloha databáze** před každým nasazením, které mění schéma ([backup.md](backup.md)).
2. **Build** z uzamčených závislostí: `pnpm install --frozen-lockfile`, `pnpm build`.
3. **Migrace:** `pnpm db:deploy` proti produkční databázi. Migrace jsou jen dopředné; existující migrace se nepřepisují. Druhá migrace vyžaduje rozšíření `btree_gist`, takže databázový uživatel musí mít právo ho vytvořit, nebo ho musí předem vytvořit správce.
4. **Start** API, MCP a nasazení statického webu.
5. **Ověření:** přihlášení, načtení katalogu, `POST /availability/search`, čtení stavu synchronizace (viz UC10) a kontrola, že nikde nejsou demo účty.
6. **První synchronizace STAG**, aby místnosti měly ověřené pokrytí (bez ní je dostupnost neověřená).

**Nikdy v produkci:** `pnpm db:seed` (vytváří demo účty s heslem `eventos123`), `pnpm db:reset`, `pnpm db:migrate` (je pro vývojáře), `docker compose down -v`.

## 6. Návrat a nouzová obnova

- Migrace nemají zpětný krok. Návrat po vadné migraci = **obnova databáze ze zálohy** a nasazení předchozí verze aplikace.
- Aplikace je bezstavová kromě databáze, takže návrat aplikace je výměna image nebo buildu.
- Po obnově starší zálohy je třeba znovu spustit synchronizaci (viz [backup.md](backup.md)).

## 7. Kontrola zdraví a provoz

- **Existující stav:** API má veřejný `GET /api/health` (`HealthController` v `apps/api/src/modules/health/health.module.ts`, zapojený v `AppModule`). Nevyžaduje token, provede `SELECT 1` přes Prisma a vrací `{ status: 'ok', db: true, time }`.
- **Omezení:** při chybě databáze vrací `{ status: 'degraded', db: false, time }` se stejným HTTP 200. Provozní kontrola proto musí číst tělo odpovědi, samotný kód 200 nedokazuje zdravou DB. Swagger (`/api/docs`) kontrolu dostupnosti databáze nenahrazuje.
- Docker healthcheck čte tělo `/api/health` a vyžaduje `db: true`; tím zachytí databázovou chybu i při HTTP 200.
- Logy do standardního výstupu, bez hesel, tokenů a obsahu zpráv.
- Viditelnost `SyncRun` v admin UI (poslední běh, výsledek, pokrytí), viz UC10.

## 8. Volitelné hostování

O-01 počítá s možností Render nebo Railway. Výběr není rozhodnutý. Jakmile bude, zapíše se do ADR a do tohoto dokumentu (cena, limity, region, správa tajemství, zálohy databáze u poskytovatele).
