# EventOS

Univerzitní systém pro plánování a operativní správu akcí. Z dat UHK STAG zjistí obsazenost místností; vlastní akce, rezervace a přihlášky uchovává odděleně. Ruční ovládání a AI přes naše MCP používají stejné služby a oprávnění.

**Toto je funkční vývojový základ, nikoli dokončený informační systém.** Fungují přihlášení, katalog, detail s týdenním rozvrhem, hledání místností a kontrola konfliktů přes skutečné API. Přijatý základ zahrnuje také API akcí (B-12), [živý katalog STAG](docs/STAG-CATALOG.md), [import rozvrhů přes CLI](docs/STAG-SCHEDULE.md), [admin synchronizaci a evidenci běhů](docs/STAG-SYNC-RUNS.md) z #78, migrace, fixture import a sdílené kontrakty. Automatické stahování zůstává vypnuté.

Přijaté [AI PoC](docs/AI-POC.md), [backend asistenta](docs/AI-AGENT.md) a [webový chat](docs/AI-CHAT.md) z #79/#85/#86 poskytují čtecí AI cestu přes vlastní MCP a stejná REST pravidla. Tarif a kvóty musí ještě potvrdit vlastník.

[AI návrhy A-20](docs/AI-ACTIONS.md) navazují na společný tok PR #112:
`POST /api/ai/actions` a čtyři MCP nástroje ukládají návrhy s vlastníkem a platností
10 minut. Při `AI_DRAFT_PROPOSALS_ENABLED=true` lze v EventOS potvrdit CREATE_EVENT
a plánovanou rezervaci PLAN_RESERVATION z chatu. Navazující A-21 přidává potvrzení
CREATE_RESERVATION z REST/MCP se stejnou rezervační službou a auditem AI.
CANCEL_RESERVATION a REGISTER_FOR_EVENT jsou zatím pouze návrhy; confirm je odmítne
bez doménového zápisu. Vytvoření návrhu samo nic neprovede.

Přijaté [rezervace B-13](docs/RESERVATIONS.md) z #94 umožňují skutečný zápis a rušení nad API akcí. Průvodce FE-11 zůstává samostatný přírůstek.

Tato větev FE-13 / #96 přidává [seznam a detail akcí a čtení vlastní účasti](docs/FE-13.md) nad skutečným API. Přihlašování a odhlašování čeká na B-14.

[Import rozvrhů I-03](docs/STAG-SCHEDULE.md) z #77 je přijatý; LIVE dostupnost platí jen pro úspěšně importované období. Samotný výběr termínu nic nevytváří ani nerezervuje. Přihlášky, potvrzené AI zápisy a další obrazovky mají vlastní části [plánu](docs/ROADMAP.md). Neimplementované endpointy vracejí `501` s číslem balíčku.

## Začni tady

Backend rezervací má připravené vytvoření, seznam a zrušení pro existující akce,
včetně oprávnění, konfliktů, auditu a souběhu. [Rozsah a návaznost B-13](docs/RESERVATIONS.md)
navazují na přijaté vytvoření akce v B-12 a oddělují backend od dosud
nedokončeného webového průvodce. Výběr termínu v nynějším UI sám rezervaci nevytváří.

1. Rozběhni mock režim níže. Nevyžaduje Docker, databázi, STAG ani AI klíč.
2. Přečti [pravidla spolupráce](CONTRIBUTING.md) a [pravidla systému](docs/DOMAIN.md).
3. Vyber [pracovní balíček](docs/BACKLOG.md) a jeho [GitHub Issue](https://github.com/RealProfMichael/eventos/issues).
4. Pro backend nebo propojení funkcí rozběhni plný režim. Frontend začni proti smluvenému mocku.

## Mock režim: první spuštění

Potřebuješ Git, **Node.js 24** a **pnpm 10.34.6**. Verzi pnpm určuje `packageManager`, verzi Node `.node-version`/`.nvmrc`.

```powershell
git clone https://github.com/RealProfMichael/eventos.git
cd eventos
pnpm install --frozen-lockfile
pnpm setup:mock
pnpm dev
```

Otevři [aplikaci](http://localhost:5173). Přihlašovací údaje jsou stejné pro mock a lokální databázi:

| E-mail                    | Role            | Heslo      |
| ------------------------- | --------------- | ---------- |
| admin@eventos.local       | administrátor   | eventos123 |
| spravce@eventos.local     | správce prostor | eventos123 |
| organizator@eventos.local | organizátor     | eventos123 |
| student@eventos.local     | člen            | eventos123 |

Mock obsahuje menší katalog, čtyři role a přiznaný testovací rozvrh místností J2/J3 v období září 2026 až leden 2027. Ostatní místnosti mají neověřené pokrytí. Neimplementované mock endpointy vracejí `501`; nikdy se potichu nepřipojí k živému API. Nový frontend balíček si vytvoří vlastní soubor v `apps/web/src/mocks/` a odpověď ověří příslušným Zod schématem. Postup hledání a hranice nynější implementace jsou v [návodu](docs/ROOM-SEARCH.md).

Pravidla textového hledání a kombinování filtrů popisuje [návod ke katalogu](docs/CATALOG.md).

## Plný lokální režim: skutečné API a databáze

Navíc potřebuješ běžící Docker Desktop. Používají se porty 5432, 1025, 8025 a 8080; případné kolize vyřeš podle [infrastruktury](docs/05-infrastructure/README.md).

```powershell
pnpm setup:full
pnpm db:up
pnpm db:deploy
pnpm db:seed
pnpm dev:full
```

`setup:full` vytvoří chybějící `.env` z příkladů a přepne web na `VITE_USE_MOCKS=false`. Existující API/MCP konfiguraci nepřepíše. `db:deploy` aplikuje uložené migrace; `db:migrate` je až pro autora nové změny modelu. Seed je lokální demo nástroj, spouštěj ho před prací, nikoli během provozu aplikace. Nepoužívej `db:reset` na databázi s vlastními daty.

| Služba                    | Adresa                                                                       |
| ------------------------- | ---------------------------------------------------------------------------- |
| Web                       | http://localhost:5173                                                        |
| API                       | http://localhost:3000/api                                                    |
| Swagger a OpenAPI         | http://localhost:3000/api/docs · http://localhost:3000/api/docs-json         |
| Mailpit (lokální e-maily) | http://localhost:8025                                                        |
| Adminer                   | http://localhost:8080 (server `postgres`, databáze/uživatel/heslo `eventos`) |

Seed načte 315 místností a rozvrhy **osmi** místností z uložených dat. Ověřené demo období je `2026-09-01T00:00:00Z` až `2027-02-01T00:00:00Z`; ostatní místnosti mají neověřené pokrytí. Zdroj `FIXTURE` musí být přiznaný v UI i při prezentaci. Vlastní rezervace EventOS se nezapisují do STAG a nepředstavují oficiální rezervaci univerzity.

MCP spouštěj v samostatném terminálu, po sestavení:

```powershell
pnpm build
pnpm mcp:stdio
```

Stdio je protokol pro MCP klienta, nikoli chat v terminálu. Nástroje pro katalog lze zkoušet přes `pnpm mcp:inspect`. HTTP režim pro externího klienta je `pnpm mcp:http`: endpoint `http://127.0.0.1:3001/mcp` a hlavička `Authorization: Bearer <token>`. Demo účet se v HTTP režimu nepoužije. Agent má vlastní balíček A-11. Viz [architektura a MCP](docs/ARCHITECTURE.md).

Samostatný příkaz `pnpm ai:poc 'dotaz'` umí místní read-only smyčku nad MCP stdio. Vyžaduje vlastní klíč v backend `.env`, běžící API a explicitní token. [Návod k bezplatnému tarifu, spuštění a omezením](docs/AI-POC.md) odlišuje řízené testy od konkrétního živého ověření. HTTP transport z #70 k této ukázce nepotřebuješ.

## Kontrola před PR

```powershell
pnpm check
```

Kontrola ověřuje plán a odkazy, lint, formátování, typy, unit/kontrakt testy a build všech čtyř balíčků. CI navíc testuje migrace, dvojí seed, skutečné API, oprávnění a souběh rezervací proti PostgreSQL 17. Lokální [integrační ověření](docs/05-infrastructure/README.md#integrační-testy) používá výhradně `TEST_DATABASE_URL` s názvem databáze končícím `_test`.

## Mapa repozitáře

| Místo                        | Účel                                                      |
| ---------------------------- | --------------------------------------------------------- |
| `apps/web/src/features/`     | jednotlivé obrazovky SPA                                  |
| `apps/web/src/mocks/`        | samostatný frontend bez backendu                          |
| `apps/api/src/modules/`      | controller → service, modulární backend                   |
| `apps/api/src/common/`       | přihlášení, politiky, transakční zámky, chyby             |
| `apps/api/prisma/`           | model, verzované migrace a demo seed                      |
| `apps/mcp/src/tools/`        | nástroje nad REST API, bez přímého přístupu do DB         |
| `packages/shared/src/`       | Zod kontrakty, typy, časové funkce, doménové události     |
| `scripts/work-packages.json` | jediný zdroj pracovních balíčků                           |
| `docs/`                      | požadavky, pravidla, architektura a generovaný plán       |
| `fixtures/stag/`             | uložené skutečné odpovědi STAG pro reprodukovatelné testy |

[Požadavky předmětu](docs/REQUIREMENTS.md) · [Pravidla systému](docs/DOMAIN.md) · [API smlouvy](docs/API.md) · [STAG klient](docs/STAG-CLIENT.md) · [Živý katalog a import](docs/STAG-CATALOG.md) · [Živé rozvrhy](docs/STAG-SCHEDULE.md) · [Tým](docs/TEAM.md) · [Demo](docs/DEMO.md).

Výchozí větev je **master**. GitHub Issues jsou závazný seznam převzaté práce; generované dokumenty popisují její zadání. Na dostupném tarifu soukromého repa není ochrana větve vynucená GitHubem; tým proto dodržuje ruční kontrolu PR a jedno schválení od kolegy.
