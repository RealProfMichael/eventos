# EventOS

Univerzitní systém pro plánování a operativní správu akcí. Z dat UHK STAG zjistí obsazenost místností; vlastní akce, rezervace a přihlášky uchovává odděleně. Web a AI asistent s vlastním MCP používají stejné služby a oprávnění.

Organizátor může vyhledat prostor, založit akci s rezervací, zveřejnit ji a přesunout při výpadku. Člen vidí dostupné akce v kalendáři, přihlásí se nebo vstoupí na čekací listinu a dostává oznámení o změnách. Správce rozhoduje žádosti. Administrátor spravuje účty, skupiny, místnosti a synchronizaci STAG.

[Webový asistent](docs/AI-CHAT.md) čte dostupnost a připravuje podporované operace. Změnu provede až po výslovném potvrzení uživatelem a nové kontrole API. [Živý import STAG](docs/STAG-SYNC-RUNS.md) eviduje zdroj, čerstvost a pokrytí rozvrhu po místnostech. Automatickou synchronizaci lze zapnout konfigurací.

[Dokumentace](docs/README.md) · [Případy užití a obrazovky](docs/02-use-cases/README.md) · [Přejímací demo](docs/presentation/README.md)

## Spuštění

| Potřebuji                             | Režim                                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------------------------- |
| Spustit celou aplikaci v kontejnerech | [Docker Compose, profil full](docs/05-infrastructure/docker.md#celý-stack-v-kontejnerech) |
| Prohlédnout si rozhraní bez databáze  | [Mock režim](#mock-režim-bez-databáze)                                                    |
| Pracovat na webu, API nebo MCP        | [Plný lokální režim](#plný-lokální-režim-skutečné-api-a-databáze)                         |

## Mock režim bez databáze

Potřebuješ Git, **Node.js 24** a **pnpm 10.34.6**. Verzi pnpm určuje `packageManager`, verzi Node `.node-version`/`.nvmrc`.

```powershell
git clone https://github.com/RealProfMichael/eventos.git
cd eventos
pnpm install --frozen-lockfile
pnpm setup:mock
pnpm dev
```

Otevři [aplikaci](http://localhost:5173). Tyto testovací účty používá mock a lokální demo seed.

| E-mail                    | Role            | Heslo      |
| ------------------------- | --------------- | ---------- |
| admin@eventos.local       | administrátor   | eventos123 |
| spravce@eventos.local     | správce prostor | eventos123 |
| organizator@eventos.local | organizátor     | eventos123 |
| student@eventos.local     | člen            | eventos123 |

Mock obsahuje menší katalog, čtyři role a přiznaný testovací rozvrh místností J2/J3 v období září 2026 až leden 2027. Ostatní místnosti mají neověřené pokrytí. Nepodporované mock požadavky skončí stavem `501`. Postup hledání popisuje [návod](docs/ROOM-SEARCH.md).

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

Seed načte katalog 315 místností a vyčištěné vzorky rozvrhů **osmi** místností. Ověřené demo období je `2026-09-01T00:00:00Z` až `2027-02-01T00:00:00Z`; ostatní místnosti mají neověřené pokrytí. Zdroj `FIXTURE` musí být přiznaný v UI i při prezentaci. Vlastní rezervace EventOS se nezapisují do STAG a nepředstavují oficiální rezervaci univerzity.

MCP spouštěj v samostatném terminálu, po sestavení:

```powershell
pnpm build
pnpm mcp:stdio
```

Stdio používá externí MCP klient. Nástroje pro katalog lze zkoušet přes `pnpm mcp:inspect`. Příkaz `pnpm mcp:http` spouští endpoint `http://127.0.0.1:3001/mcp` pro HTTP klienta s hlavičkou `Authorization: Bearer <token>`. Běžný uživatel používá chat ve webové aplikaci. [Architektura a MCP](docs/ARCHITECTURE.md)

Pro webového asistenta nastav modelový klíč jen na backendu a spusť MCP v HTTP režimu. Podrobnosti jsou v [návodu k AI asistentovi](docs/AI-CHAT.md). [Potvrzované AI návrhy](docs/AI-ACTIONS.md) mají společná oprávnění s ručním ovládáním.

## Kontrola před PR

```powershell
pnpm check
```

Kontrola ověřuje plán a odkazy, lint, formátování, typy, unit/kontrakt testy a sestavení. CI navíc spouští `pnpm test:e2e` s migracemi, dvojím seedem, HTTP, MCP a Chromium proti PostgreSQL 17. Lokální [integrační ověření](docs/05-infrastructure/README.md#integrační-testy) používá výhradně `TEST_DATABASE_URL` s názvem databáze končícím `_test`.

## Mapa repozitáře

| Místo                        | Účel                                                  |
| ---------------------------- | ----------------------------------------------------- |
| `apps/web/src/features/`     | jednotlivé obrazovky SPA                              |
| `apps/web/src/mocks/`        | samostatný frontend bez backendu                      |
| `apps/api/src/modules/`      | controller → service, modulární backend               |
| `apps/api/src/common/`       | přihlášení, politiky, transakční zámky, chyby         |
| `apps/api/prisma/`           | model, verzované migrace a demo seed                  |
| `apps/mcp/src/tools/`        | nástroje nad REST API, bez přímého přístupu do DB     |
| `packages/shared/src/`       | Zod kontrakty, typy, časové funkce, doménové události |
| `scripts/work-packages.json` | jediný zdroj pracovních balíčků                       |
| `docs/`                      | požadavky, pravidla, architektura a generovaný plán   |
| `fixtures/stag/`             | katalog a vyčištěné vzorky rozvrhů pro demo a testy   |

Další podrobnosti najdeš v [rozcestníku dokumentace](docs/README.md). Postup práce s větvemi, testy a revizemi je v [CONTRIBUTING.md](CONTRIBUTING.md).
