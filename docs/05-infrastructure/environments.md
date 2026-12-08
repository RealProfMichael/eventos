# Prostředí a konfigurace

## 1. Přehled prostředí

| Prostředí           | Spuštění                                                                                     | Co běží                                                          | Data                                    |
| ------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------- |
| **Mock**            | `pnpm setup:mock`, `pnpm dev`                                                                | jen web proti MSW mockům (`apps/web/src/mocks`), port 5173       | menší katalog v mocku, bez DB           |
| **Plný lokální**    | `pnpm setup:full`, `pnpm db:up`, `pnpm db:deploy`, volitelně `pnpm db:seed`, `pnpm dev:full` | web (5173), API (3000), PostgreSQL, Mailpit, Adminer             | demo seed je výslovný krok              |
| **MCP lokálně**     | `pnpm build`, `pnpm mcp:stdio` / `pnpm mcp:inspect`                                          | stdio MCP server proti běžícímu API                              | z API                                   |
| **Integrační test** | `pnpm test:integration` s `TEST_DATABASE_URL`                                                | oddělená DB `*_test`, API na volném portu                        | migrace + dvojí seed, uklízí po sobě    |
| **CI**              | GitHub Actions (`ci.yml`)                                                                    | `pnpm check` a `pnpm test:integration` nad PostgreSQL 17 service | DB `eventos_test`, bez externích služeb |
| **Produkce**        | **návrh**, viz [deployment.md](deployment.md)                                                | API, web, MCP, DB, SMTP, HTTPS                                   | skutečná data, zálohy                   |

Společné požadavky: **Node.js 24** (`.node-version`, v `package.json` `engines` `>=24 <25`; `scripts/preflight.mjs` povolí jen hlavní verzi 24), **pnpm 10.34.6** (`packageManager`), Docker pro DB.

## 2. Nastavovací skripty

- **`pnpm setup:mock`** nastaví v `apps/web/.env.local` `VITE_USE_MOCKS=true`.
- **`pnpm setup:full`** vytvoří chybějící `apps/api/.env` a `apps/mcp/.env` zkopírováním `.env.example`, v `apps/web/.env.local` nastaví `VITE_USE_MOCKS=false`. **Existující soubory nepřepisuje**, takže uložené klíče a hesla zůstanou.
- **`pnpm dev` / `pnpm dev:full`** nejprve spustí `scripts/preflight.mjs`, který zkontroluje verzi Node, že byl spuštěn odpovídající `setup`, a u plného režimu že `apps/api/.env` existuje a obsahuje `DATABASE_URL`. Při chybě skončí s kódem 1 a srozumitelnou hláškou.
- Soubory `.env` a `.env.local` jsou v `.gitignore`; `.env.example` ne. Do gitu patří jen příklady bez tajných hodnot.

## 3. Proměnné API (`apps/api/.env`)

| Proměnná                       | Výchozí v příkladu                                                  | Účel                                                        | Tajná?           |
| ------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------- |
| `DATABASE_URL`                 | `postgresql://eventos:eventos@localhost:5432/eventos?schema=public` | připojení k PostgreSQL (odpovídá `docker-compose.yml`)      | ano (v produkci) |
| `PORT`                         | `3000`                                                              | port API                                                    | ne               |
| `WEB_ORIGIN`                   | `http://localhost:5173`                                             | jediný povolený CORS origin (s `credentials: true`)         | ne               |
| `JWT_SECRET`                   | `dev-secret-change-me`                                              | podpis přístupových tokenů                                  | **ano**          |
| `JWT_EXPIRES_IN`               | `7d`                                                                | platnost tokenu (integrační test používá `1h`)              | ne               |
| `STAG_BASE_URL`                | `https://stagws.uhk.cz/ws/services/rest2`                           | zdroj budov, místností a rozvrhů (I-01 až I-04)             | ne               |
| `STAG_SYNC_CRON`               | `0 3 * * *`                                                         | plán synchronizace (denně ve 3:00)                          | ne               |
| `STAG_SYNC_ENABLED`            | `false`                                                             | opt-in plánovaná synchronizace                              | ne               |
| `STAG_SYNC_BUILDINGS`          | `J`                                                                 | čárkou oddělené kódy budov; povinné při zapnuté automatice  | ne               |
| `STAG_SYNC_DAYS`               | `14`                                                                | počet dní rozvrhu, 1–60                                     | ne               |
| `STAG_SYNC_ROOM_CODES`         | prázdné                                                             | volitelné omezení synchronizace na kódy místností           | ne               |
| `STAG_SEMESTER`                | `ZS`                                                                | semestr pro import                                          | ne               |
| `SMTP_HOST` / `SMTP_PORT`      | `localhost` / `1025`                                                | odesílání e-mailů; lokálně Mailpit (B-23)                   | v produkci ano   |
| `MAIL_FROM`                    | `EventOS <noreply@eventos.local>`                                   | odesílatel                                                  | ne               |
| `AI_PROVIDER`, `AI_MODEL`      | `google`, `gemini-2.5-flash`                                        | LLM provider a model; **kandidát**, konečný výběr dělá A-01 | ne               |
| `GOOGLE_GENERATIVE_AI_API_KEY` | prázdné                                                             | klíč LLM, **pouze v backend `.env`**                        | **ano**          |
| `MCP_URL`                      | `http://localhost:3001/mcp`                                         | adresa MCP serveru pro backend agent (A-11)                 | ne               |

## 4. Proměnné MCP (`apps/mcp/.env`)

| Proměnná                            | Výchozí v příkladu                        | Účel                                                        |
| ----------------------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| `EVENTOS_API_URL`                   | `http://localhost:3000/api`               | adresa REST API                                             |
| `EVENTOS_TOKEN`                     | prázdné                                   | hotový token uživatele pro stdio režim                      |
| `EVENTOS_EMAIL`, `EVENTOS_PASSWORD` | `organizator@eventos.local`, `eventos123` | demo přihlášení pro stdio režim (jen vývoj, jeden uživatel) |
| `MCP_PORT`                          | `3001`                                    | port HTTP režimu (A-22)                                     |

HTTP režim (A-22) nesmí používat sdílený token ani přihlášení demo účtem; každý klient má vlastní Bearer token a vlastní instanci.

## 5. Proměnné webu a testů

| Proměnná            | Kde                   | Účel                                                                                                       |
| ------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------- |
| `VITE_USE_MOCKS`    | `apps/web/.env.local` | `true` = web proti mockům bez backendu, `false` = skutečné API. Nastavuje `setup:*`.                       |
| `TEST_DATABASE_URL` | prostředí při testu   | oddělená DB; **název musí končit `_test`**, jinak test odmítne běžet. Povinná pro `pnpm test:integration`. |

Integrační test si pro API nastaví vlastní `JWT_SECRET` a `JWT_EXPIRES_IN=1h` a `DATABASE_URL` přepíše na `TEST_DATABASE_URL`; běžná vývojová databáze se tak nikdy nepoužije.

## 6. Pravidla práce s konfigurací

- Nikdy nevkládej skutečné klíče ani hesla do `.env.example`, do issue nebo do PR.
- Před sdílením výpisu z terminálu zkontroluj, že neobsahuje hodnoty z `.env`.
- Pro každé prostředí používej **jiný** `JWT_SECRET` a jiná hesla k DB.
- Nová proměnná se přidá do příslušného `.env.example` v téže změně, ve které ji kód začne číst.
