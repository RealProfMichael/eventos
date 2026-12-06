# Docker a lokální infrastruktura

Soubor `docker-compose.yml` v kořeni repozitáře spouští jen **vývojovou infrastrukturu**. API, web a MCP běží lokálně přes `pnpm`. Produkční image zatím neexistují (O-01).

## Služby

| Služba     | Image                    | Porty (jen localhost)                          | Účel                                                                                       |
| ---------- | ------------------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `postgres` | `postgres:17-alpine`     | `127.0.0.1:5432`                               | databáze `eventos` (uživatel a heslo `eventos`), svazek `pgdata`, healthcheck `pg_isready` |
| `mailpit`  | `axllent/mailpit:latest` | `127.0.0.1:1025` (SMTP), `127.0.0.1:8025` (UI) | zachytává všechny „odeslané“ e-maily; **nic neodesílá ven**                                |
| `adminer`  | `adminer:latest`         | `127.0.0.1:8080`                               | webové UI do databáze (server `postgres`, uživatel a heslo `eventos`)                      |

- Všechny služby mají `restart: unless-stopped`. Adminer čeká na `postgres` (`depends_on`).
- Porty jsou svázané s `127.0.0.1`, takže služby **nejsou dostupné z jiných zařízení v síti**.
- Databáze ukládá data do pojmenovaného svazku `pgdata`; přežije restart i `docker compose down`.
- Mailpit nemá svazek. Zprávy v něm nejsou trvalé.

## Příkazy

| Příkaz                            | Co dělá                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| `pnpm db:up`                      | spustí jen databázi, Mailpit a Adminer (`docker compose up -d`)                      |
| `pnpm db:down`                    | zastaví a odstraní kontejnery, **svazek zachová** (`docker compose down`)            |
| `pnpm stack:up`                   | sestaví a spustí profil `full`: API, web, MCP a vývojovou infrastrukturu             |
| `pnpm stack:down`                 | zastaví profil `full`, **svazek databáze zachová**                                   |
| `docker compose ps`               | stav služeb a zdraví databáze                                                        |
| `docker compose logs -f postgres` | průběžný výpis logu databáze                                                         |
| `pnpm db:deploy`                  | aplikuje uložené migrace (bezpečné i opakovaně)                                      |
| `pnpm db:seed`                    | načte demo uživatele, katalog, rozvrhy a ukázkovou akci (lze opakovat bez duplikace) |
| `pnpm db:studio`                  | Prisma Studio jako alternativa k Adminer                                             |

**Nebezpečné příkazy:** `docker compose down -v` a `pnpm db:reset` **smažou data**. Nepoužívej je na databázi s vlastními daty a nejsou součástí běžného onboardingu.

## Typické problémy

- **Obsazený port 5432.** Změň v `docker-compose.yml` levou část mapování (např. `127.0.0.1:5433:5432`) a stejný port uveď v `DATABASE_URL` v `apps/api/.env`.
- **Databáze není připravená.** Počkej na stav `healthy` (`docker compose ps`), pak spusť `pnpm db:deploy`.
- **Kontejner s názvem už existuje** (u integrační databáze). Použij volný název; neodstraňuj cizí kontejner.
- **Jiná databáze v `DATABASE_URL`.** Nepřipojuj projekt k neznámé databázi.

## Testovací databáze

Integrační testy potřebují samostatnou PostgreSQL 17 s názvem končícím `_test` a s právem použít rozšíření `btree_gist` (vylučovací omezení rezervací). Postup je v [README](README.md#integrační-testy). Tato databáze **není součástí `docker-compose.yml`**; běží jako dočasný kontejner a po testu se odstraní.

## Profil `full` (O-01)

`Dockerfile` v kořeni má tři cíle: `api`, `web` a `mcp`. `pnpm stack:up` je sestaví a spustí spolu s Postgresem, Mailpitem a Adminerem. Mailpit a Adminer zůstávají jen u lokálního profilu; do cizího hostingu se nekopírují.

| Služba | Obraz     | Port na localhostu | Poznámka                                                                                                                   |
| ------ | --------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `api`  | cíl `api` | `3000`             | při startu spustí `prisma migrate deploy`, pak `node dist/main.js`                                                         |
| `web`  | cíl `web` | `8088`             | statický build s `VITE_USE_MOCKS=false`, `/api` proxy podle `API_UPSTREAM` (v Compose `http://api:3000`), limit těla 2 MiB |
| `mcp`  | cíl `mcp` | `3001`             | HTTP režim, uvnitř kontejneru `0.0.0.0`, ven jen `127.0.0.1`; prohlížečový `Origin` musí být v `MCP_ALLOWED_ORIGINS`       |

API čeká, až `GET /api/health` vrátí `db: true`. Samotný HTTP 200 při chybě databáze dál nestačí. Web a MCP startují až po této kontrole. Seed se nespouští automaticky. Až je API zdravé, demo data nahraje stávající `pnpm db:seed` proti publikovanému portu `5432`.

`JWT_SECRET` v profilu `full` má vývojovou výchozí hodnotu. Před jiným než lokálním během ji nastav v prostředí. Heslo databáze v compose zůstává `eventos/eventos` a porty jsou vázané na `127.0.0.1`.

Volitelné nasazení na Render nebo Railway používá stejné tři cíle jako samostatné služby a spravovanou PostgreSQL. Postup a proměnné jsou v [deployment.md](deployment.md). Tento repozitář sám účet u poskytovatele nezakládá.

## Doporučení (návrh)

- Místo `latest` u `mailpit` a `adminer` připnout konkrétní verzi, aby se vývojové prostředí nezměnilo nečekaně.
- Heslo databáze `eventos/eventos` je v pořádku pro lokální vývoj na `127.0.0.1`. V jiném prostředí použít vlastní údaje a nevystavovat port 5432 ven.
- Adminer a Mailpit nepatří do produkčního nasazení.
