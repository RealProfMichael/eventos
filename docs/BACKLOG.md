# Pracovní balíčky

<!-- GENERATED: scripts/work-packages.json; pnpm plan:generate -->

Jeden balíček je cíl, nikoli povinně jeden velký PR. Rozdělte jej na malé ověřitelné kroky. Soubory v rozsahu jsou místa práce, ne výhradní vlastnictví. `depends` a integrační závislosti musí být hotové při přijetí balíčku; frontend může začít proti sdílenému kontraktu a vlastnímu MSW souboru.

## WP-F0-13

**Zpřístupnit existující repo týmu a zavést PR workflow** · ops · S · planned

Fáze 0, uzávěrka 2026-10-11.

Repo RealProfMichael/eventos a master již existují. Pozvat konkrétní GitHub účty pěti kolegů, ověřit přijetí pozvánek, přidělit patrony a vyzkoušet PR. Soukromé repo aktuálně nepodporuje vynucenou ochranu větve na dostupném tarifu: uplatnit ruční pravidlo jednoho review a zeleného CI. Projects je volitelný; Issues jsou dostačující. Žádné zakládání druhého repa ani změna na public.

**Rozsah:** `.github/`, `scripts/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Repo RealProfMichael/eventos a master již existují. Pozvat konkrétní GitHub účty pěti kolegů, ověřit přijetí pozvánek, přidělit patrony a vyzkoušet PR. Soukromé repo aktuálně nepodporuje vynucenou ochranu větve na dostupném tarifu: uplatnit ruční pravidlo jednoho review a zeleného CI. Projects je volitelný; Issues jsou dostačující. Žádné zakládání druhého repa ani změna na public.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-F0-14

**Každý člen: rozběhnout projekt lokálně a poslat první PR** · ops · S · planned

Fáze 0, uzávěrka 2026-10-11.

Každý: Node 24, pnpm 10.34.6, clone skutečného repa, pnpm install --frozen-lockfile, pnpm setup:mock, pnpm dev. První malý PR přidá vlastní soubor docs/team/<github-login>.md. Backend vývojář navíc projde plný režim v README. Neměnit všichni současně jednu tabulku.

**Rozsah:** `.github/`, `scripts/`.

**Dokončit po:** [WP-F0-13](BACKLOG.md#wp-f0-13).

**Přijetí:**

- Každý: Node 24, pnpm 10.34.6, clone skutečného repa, pnpm install --frozen-lockfile, pnpm setup:mock, pnpm dev. První malý PR přidá vlastní soubor docs/team/<github-login>.md. Backend vývojář navíc projde plný režim v README. Neměnit všichni současně jednu tabulku.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-D-01

**Business popis problému, cílové skupiny, persony** · doc · S · planned

Fáze 1, uzávěrka 2026-10-28.

docs/01-business – jaký problém řešíme, pro koho, persony (organizátor, správce, student), přínosy.

**Rozsah:** `docs/01-business`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- docs/01-business – jaký problém řešíme, pro koho, persony (organizátor, správce, student), přínosy.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-D-02

**Big Picture modulu** · doc · S · planned

Fáze 1, uzávěrka 2026-10-28.

Kontextový diagram, hlavní toky (STAG → EventOS → uživatelé, AI).

**Rozsah:** `docs/01-business`.

**Dokončit po:** [WP-D-01](BACKLOG.md#wp-d-01).

**Přijetí:**

- Kontextový diagram, hlavní toky (STAG → EventOS → uživatelé, AI).
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-D-03

**Use casy – seznam a detailní design (scénáře, wireframy)** · doc · M · done

Fáze 1, uzávěrka 2026-10-28.

docs/02-use-cases – UC1–UC11: aktéři, hlavní scénář, alternativy, wireframe, AI ekvivalent.

**Rozsah:** `docs/02-use-cases`.

**Dokončit po:** [WP-D-01](BACKLOG.md#wp-d-01).

**Přijetí:**

- docs/02-use-cases – UC1–UC11: aktéři, hlavní scénář, alternativy, wireframe, AI ekvivalent.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-D-04

**Popis architektury (C4) a ADR** · doc · M · done

Fáze 1, uzávěrka 2026-10-28.

docs/03-architecture – C4 kontext/kontejnery/komponenty, modulární monolit, event bus, MCP. Doplnit ADR.

**Rozsah:** `docs/03-architecture`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- docs/03-architecture – C4 kontext/kontejnery/komponenty, modulární monolit, event bus, MCP. Doplnit ADR.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-D-05

**Datový model (ERD + popis entit)** · doc · S · done

Fáze 1, uzávěrka 2026-10-28.

docs/04-data-model – ERD z prisma/schema.prisma a popis entit a stavů.

**Rozsah:** `docs/04-data-model`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- docs/04-data-model – ERD z prisma/schema.prisma a popis entit a stavů.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-D-06

**Návrh infrastruktury** · doc · S · done

Fáze 1, uzávěrka 2026-10-28.

docs/05-infrastructure – Docker, prostředí, nasazení, bezpečnost, zálohy.

**Rozsah:** `docs/05-infrastructure`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- docs/05-infrastructure – Docker, prostředí, nasazení, bezpečnost, zálohy.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-I-01

**STAG klient (typované volání, retry, limit souběhu, cache)** · int · M · done

Fáze 1, uzávěrka 2026-10-28.

apps/api/src/modules/stag-sync – StagClient nad STAG_BASE_URL, typy odpovědí, retry s backoffem, max N souběžných requestů, testy proti fixtures/stag.

**Rozsah:** `apps/api/src/modules/stag-sync/`, `scripts/stag-probe.mjs`, `docs/STAG-CLIENT.md`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- apps/api/src/modules/stag-sync – StagClient nad STAG_BASE_URL, typy odpovědí, retry s backoffem, max N souběžných requestů, testy proti fixtures/stag.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-I-02

**Import budov a místností ze STAG** · int · M · done

Fáze 1, uzávěrka 2026-10-28.

Živý upsert Building/Room podle budovy a kódu. Externí identifikatorMistnost není unikátní; vyřešit aliasy stejného prostoru nebo je zachovat jako neověřené pro rezervaci. Doplnit vybavení, typy, veřejně rezervovatelné prostory, deaktivaci zrušených místností a názvy budov.

**Rozsah:** `apps/api/src/modules/stag-sync/`, `scripts/stag-catalog.mjs`, `scripts/catalog-integration.mjs`, `docs/STAG-CATALOG.md`, `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261019220000_catalog_validity/`, `apps/api/src/common/prisma/resource-locks.ts`, `packages/shared/src/availability-rules.ts`.

**Dokončit po:** [WP-I-01](BACKLOG.md#wp-i-01).

**Přijetí:**

- Živý upsert je opakovatelný, nezakládá falešnou nezávislou dostupnost aliasů a nemaže lokální rezervace.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-I-03

**Import rozvrhů a materializace výskytů (ScheduleOccurrence)** · int · L · done

Fáze 1, uzávěrka 2026-10-28.

Fixture import a materializace všech 382 zdrojových položek jsou hotové. Implementovat stejný postup pro živý STAG: identita sourceKey, R/J/Z/G/B (B je živě ověřená blokace), nullable roakIdno/semestr, datum nebo J s datumOd=datumDo, K/S/L, nekonaSe, Praha a DST. Neznámá pravidla nesmějí označit pokrytí za ověřené. HTTP načíst před transakcí, zápis pod room:<id> zámkem, kompletní nahrazení včetně smazaných akcí.

**Rozsah:** `apps/api/src/modules/stag-sync/`, `scripts/stag-schedule.mjs`, `scripts/schedule-integration.mjs`, `docs/STAG-SCHEDULE.md`.

**Dokončit po:** [WP-I-02](BACKLOG.md#wp-i-02).

**Přijetí:**

- Fixture import a materializace všech 382 zdrojových položek jsou hotové. Implementovat stejný postup pro živý STAG: identita sourceKey, R/J/Z/G/B (B je živě ověřená blokace), nullable roakIdno/semestr, datum nebo J s datumOd=datumDo, K/S/L, nekonaSe, Praha a DST. Neznámá pravidla nesmějí označit pokrytí za ověřené. HTTP načíst před transakcí, zápis pod room:<id> zámkem, kompletní nahrazení včetně smazaných akcí.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-I-04

**Plánovaná synchronizace (cron), ruční spuštění, SyncRun log** · int · S · done

Fáze 1, uzávěrka 2026-10-28.

@Cron(STAG_SYNC_CRON), POST /admin/stag/sync, GET /admin/stag/runs, emit stag.sync.finished.

**Rozsah:** `apps/api/src/modules/stag-sync/`, `apps/api/src/common/prisma/prisma.service.ts`, `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261021000000_sync_run_lease/`, `packages/shared/src/schemas/stag.ts`, `packages/shared/src/contracts.ts`, `apps/web/src/mocks/stag.ts`, `scripts/sync-runs-integration.mjs`, `docs/STAG-SYNC-RUNS.md`.

**Dokončit po:** [WP-I-02](BACKLOG.md#wp-i-02), [WP-I-03](BACKLOG.md#wp-i-03).

**Přijetí:**

- @Cron(STAG_SYNC_CRON), POST /admin/stag/sync, GET /admin/stag/runs, emit stag.sync.finished.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-01

**Auth rozšíření: registrace, změna hesla** · be · S · done

Fáze 1, uzávěrka 2026-10-28.

POST /auth/register (role MEMBER), změna hesla, validace přes shared schémata.

**Rozsah:** `apps/api/src/modules/auth/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- POST /auth/register (role MEMBER), změna hesla, validace přes shared schémata.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-02

**RBAC politiky (vlastník vs. správce vs. admin)** · be · M · planned

Fáze 1, uzávěrka 2026-10-28.

Helper/policy služba: organizátor smí měnit jen své akce, správce schvaluje, admin vše. Testy.

**Rozsah:** `apps/api/src/common/auth/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Helper/policy služba: organizátor smí měnit jen své akce, správce schvaluje, admin vše. Testy.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-03

**Katalog API – rozšíření filtrů a detailu** · be · S · done

Fáze 1, uzávěrka 2026-10-28.

Rozšířit existující katalog a filtry bez změny pole Room[] na stránkovaný tvar. Detail místnosti a filtrování existují. Nové endpointy či stránkování přidat až dohodou nad contracts.ts; mapu řešit pouze pokud zůstane čas.

**Rozsah:** `apps/api/src/modules/catalog/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Rozšířit existující katalog a filtry bez změny pole Room[] na stránkovaný tvar. Detail místnosti a filtrování existují. Nové endpointy či stránkování přidat až dohodou nad contracts.ts; mapu řešit pouze pokud zůstane čas.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-04

**Obsazenost místnosti v čase** · be · M · done

Fáze 1, uzávěrka 2026-10-28.

Hotové API {items, coverage}: rozvrh STAG, PENDING/CONFIRMED rezervace a blokace v konzistentním snapshotu. Testováno prázdné/neověřené pokrytí, zestárnutí LIVE, soukromé názvy draftů a validace intervalů. Živá synchronizace zůstává I-03; UI timeline FE-04.

**Rozsah:** `apps/api/src/modules/catalog/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Skutečné API agreguje všechny tři zdroje, neoznačí neověřené nebo staré pokrytí jako volno a neprozradí cizí soukromé akce.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-01

**Design systém a layout** · fe · M · planned

Fáze 1, uzávěrka 2026-10-28.

shadcn/ui komponenty (dialog, select, tabs, toast, dropdown), barvy, typografie, loading/empty/error stavy, responzivní layout, zvoneček v hlavičce.

**Rozsah:** `apps/web/src/components/ui`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- shadcn/ui komponenty (dialog, select, tabs, toast, dropdown), barvy, typografie, loading/empty/error stavy, responzivní layout, zvoneček v hlavičce.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-02

**Login, odhlášení, chráněné routy, menu podle role** · fe · S · done

Fáze 1, uzávěrka 2026-10-28.

Přihlášení, role v menu/routách, 403/404, odhlášení při 401 a vyčištění cache již fungují. Doplnit návrat na původně požadovanou stránku po přihlášení, srozumitelnou expiraci a obnovení aktuální role za běhu. Ověřit plný backend scénář všech rolí.

**Rozsah:** `apps/web/src/app`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Přímá URL i navigace respektují roli; po přepnutí uživatele neuniknou jeho předchozí data, návrat a expirace jsou srozumitelné.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-03

**Katalog budov a místností (UC11)** · fe · M · planned

Fáze 1, uzávěrka 2026-10-28.

Rozšířit RoomsPage: filtry typ/vybavení, karty budov, prázdné stavy, případně mapa (GPS ze STAG).

**Rozsah:** `apps/web/src/features/catalog/RoomsPage.tsx`.

**Dokončit po:** [WP-FE-01](BACKLOG.md#wp-fe-01).

**Přijetí:**

- Rozšířit RoomsPage: filtry typ/vybavení, karty budov, prázdné stavy, případně mapa (GPS ze STAG).
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-04

**Detail místnosti s týdenním rozvrhem (UC11)** · fe · M · review

Fáze 1, uzávěrka 2026-10-28.

Detail místnosti, týdenní timeline a navigace po týdnech. Organizátor/správce/admin ověří konkrétní termín a předá RoomSelection do budoucího průvodce FE-11; samotný zápis patří B-12/B-13. Používá existující UI komponenty; dokončení celého FE-01 není podmínkou tohoto kroku.

**Rozsah:** `apps/web/src/features/catalog/RoomDetail*.tsx`, `apps/web/src/features/search/`.

**Dokončit po:** [WP-B-04](BACKLOG.md#wp-b-04), [WP-B-11](BACKLOG.md#wp-b-11).

**Pro připojení ke skutečnému API:** [WP-B-04](BACKLOG.md#wp-b-04), [WP-B-11](BACKLOG.md#wp-b-11).

**Přijetí:**

- Detail a týdenní obsazenost fungují proti skutečnému API, odlišují neověřený rozvrh a respektují práva; vybraný termín se předá po kontrole konfliktů bez vytvoření rezervace.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-01

**Výběr LLM provideru a PoC** · ai · S · planned

Fáze 1, uzávěrka 2026-10-28.

Vybrat a ověřit LLM provider s reálným klíčem, cenou/limity a podporou nástrojů. Čtecí PoC přes MCP stdio, vyměnitelný adapter a řízené integrační testy; viz docs/AI-POC.md a ADR-008. Gemini 3.5 Flash-Lite živě ověřeno 21. 10. 2026 (budovy a dostupnost); tarif a konkrétní kvóty projektu musí ještě potvrdit vlastník, A-01 zatím není dokončené. Klíč pouze v backend .env; bez příslibu bezplatné kvóty. Finální HTTP agent zůstává A-11 po A-22.

**Rozsah:** `apps/mcp/src/`, `apps/api/src/modules/ai/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Vybrat a ověřit LLM provider s reálným klíčem, cenou/limity a podporou nástrojů. Gemini je kandidát, nikoli zaručený bezplatný závazek. PoC jednoho čtecího nástroje a vyměnitelný adapter. Klíč pouze v backend .env; zaznamenat rozhodnutí do ADR.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-10

**Availability engine – vyhledání volných místností** · be · L · review

Fáze 1, uzávěrka 2026-10-28.

POST /availability/search vrací {items, summary}. Kapacita, budova, typ a veškeré požadované vybavení jsou tvrdé filtry; skóre upřednostní přiměřenou kapacitu a dřívější začátek. Jen úplné a aktuální pokrytí dovolí označit místnost jako volnou. Rozvrh, aktivní rezervace a blokace se načítají dávkově v konzistentním snapshotu. Implementováno před termínem fáze 2; čeká na review.

**Rozsah:** `apps/api/src/modules/availability/`, `apps/api/src/modules/catalog/occupancy-reader.ts`, `packages/shared/src/availability-rules.ts`.

**Dokončit po:** [WP-B-04](BACKLOG.md#wp-b-04).

**Přijetí:**

- Skutečné API filtruje a řadí deterministicky, hledá celou délku v okně, vysvětluje důvody a počet neověřených kandidátů. Unit i PostgreSQL testy ověřují filtry, pokrytí, mezery, pořadí a soukromí.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-11

**Kontrola konfliktů se srozumitelnými důvody** · be · M · review

Fáze 1, uzávěrka 2026-10-28.

POST /availability/check vysvětluje SCHEDULE/RESERVATION/BLOCK/CAPACITY/INACTIVE_ROOM/UNVERIFIED_SCHEDULE. Intervaly jsou [start,end); ignorování přesouvané rezervace vyžaduje oprávnění vlastníka/admina. Služba přijímá existující transakci pro budoucí zápisy pod zámkem. B-13/B-20 ji při zápisu zavolají znovu nad výsledným intervalem; samotný check nic nerezervuje. Implementováno před termínem fáze 2; čeká na review.

**Rozsah:** `apps/api/src/modules/availability/`, `packages/shared/src/availability-rules.ts`.

**Dokončit po:** [WP-B-04](BACKLOG.md#wp-b-04).

**Přijetí:**

- Všech šest druhů konfliktů má srozumitelný důvod; dotýkající se intervaly nekolidují, PENDING blokuje, cizí rezervaci nelze skrýt a kontrola je použitelná uvnitř zamčené transakce.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-12

**Akce (events) – CRUD a stavy** · be · M · done

Fáze 2, uzávěrka 2026-11-04.

GET/POST/PATCH /events, publish, cancel a /me/dashboard. Koncept vidí vlastník a admin, interní akce není ve veřejném seznamu a zrušenou akci vidí vlastník, admin a dosavadní účastníci. Audit vzniká ve stejné transakci; event.updated a event.cancelled až po commitu. Publikace a obnovení přihlašování vyžadují právě jednu potvrzenou rezervaci a úspěšnou kontrolu konfliktů. Číselné vstupy respektují PostgreSQL Int. Přijato v PR #80 po ověření oprav a zeleném CI.

**Rozsah:** `apps/api/src/modules/events/`.

**Dokončit po:** [WP-B-02](BACKLOG.md#wp-b-02).

**Přijetí:**

- API drží stavy a objektová práva, cizí koncept neprozradí, publikaci bez jedné potvrzené a bezkonfliktní rezervace odmítne a zrušení v jedné transakci zavře rezervace i přihlášky. Audit je v transakci, doménové události až po commitu.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-13

**Rezervace – vytvoření a zrušení s kontrolou konfliktů** · be · M · done

Fáze 2, uzávěrka 2026-11-04.

Vytvoření/zrušení rezervace: objektové oprávnění, platný interval a ověřené pokrytí. Pod event:<id> + room:<id> zámky znovu načíst data a ověřit konflikty; PENDING i CONFIRMED blokují. DB vylučovací constraint chrání souběžné rezervace. Audit ve stejné transakci, událost po commitu. Mapovat závod na srozumitelnou 409.

**Rozsah:** `apps/api/src/modules/reservations/`, `apps/web/src/mocks/reservations.ts`, `apps/web/src/mocks/event-data.ts`, `apps/web/src/mocks/occupancy.ts`, `packages/shared/src/contracts.ts`, `scripts/reservations-integration.mjs`, `docs/RESERVATIONS.md`.

**Dokončit po:** [WP-B-11](BACKLOG.md#wp-b-11), [WP-B-12](BACKLOG.md#wp-b-12).

**Přijetí:**

- Vytvoření/zrušení rezervace: objektové oprávnění, platný interval a ověřené pokrytí. Pod event:<id> + room:<id> zámky znovu načíst data a ověřit konflikty; PENDING i CONFIRMED blokují. DB vylučovací constraint chrání souběžné rezervace. Audit ve stejné transakci, událost po commitu. Mapovat závod na srozumitelnou 409.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-14

**Přihlášky na akce (kapacita, čekací listina)** · be · M · done

Fáze 2, uzávěrka 2026-11-04.

Přihlásit/odhlásit publikovanou akci: kapacita a FIFO WAITLISTED pod event:<id> zámkem, jedinečnost (eventId,userId), opětovné přihlášení zrušené přihlášky. Posun čekací listiny a audit v téže transakci. Seznam účastníků jen vlastník/admin.

**Rozsah:** `apps/api/src/modules/registrations/`.

**Dokončit po:** [WP-B-12](BACKLOG.md#wp-b-12), [WP-B-13](BACKLOG.md#wp-b-13).

**Přijetí:**

- Přihlásit/odhlásit publikovanou akci: kapacita a FIFO WAITLISTED pod event:<id> zámkem, jedinečnost (eventId,userId), opětovné přihlášení zrušené přihlášky. Posun čekací listiny a audit v téže transakci. Seznam účastníků jen vlastník/admin.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-15

**Kalendářový feed** · be · S · planned

Fáze 2, uzávěrka 2026-11-04.

GET /calendar?from&to&buildingId&roomId&mine → CalendarItem[].

**Rozsah:** `apps/api/src/modules/events/`.

**Dokončit po:** [WP-B-12](BACKLOG.md#wp-b-12), [WP-B-13](BACKLOG.md#wp-b-13).

**Přijetí:**

- GET /calendar?from&to&buildingId&roomId&mine → CalendarItem[].
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-10

**Vyhledávání volných místností (UC1)** · fe · L · review

Fáze 1, uzávěrka 2026-10-28.

Formulář (časové okno Praha, délka, kapacita, budova, typ, vybavení), výsledky s volnými úseky a timeline. Konkrétní začátek lze změnit v mezích úseku; po nové kontrole se RoomSelection předá do FE-11 bez zápisu. Existující UI komponenty umožňují dokončit tento krok nezávisle na rozšíření FE-01. Implementováno před termínem fáze 2; čeká na review.

**Rozsah:** `apps/web/src/features/search`.

**Dokončit po:** bez závislostí.

**Pro připojení ke skutečnému API:** [WP-B-10](BACKLOG.md#wp-b-10), [WP-B-11](BACKLOG.md#wp-b-11).

**Přijetí:**

- Vyhledávání funguje s mockem i skutečným API, rozlišuje nedostatek dat od obsazenosti, řeší načítání/chybu/prázdný výsledek a předá přesný ověřený interval i počet účastníků.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-11

**Průvodce vytvořením akce a rezervace (UC2)** · fe · L · planned

Fáze 2, uzávěrka 2026-11-04.

4 kroky: detaily → čas → místnost → souhrn s kontrolou konfliktů. React Hook Form + Zod schémata ze shared.

**Rozsah:** `apps/web/src/features/events/CreateEventPage.tsx`.

**Dokončit po:** [WP-FE-10](BACKLOG.md#wp-fe-10).

**Pro připojení ke skutečnému API:** [WP-B-12](BACKLOG.md#wp-b-12), [WP-B-13](BACKLOG.md#wp-b-13).

**Přijetí:**

- 4 kroky: detaily → čas → místnost → souhrn s kontrolou konfliktů. React Hook Form + Zod schémata ze shared.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-12

**Kalendář (UC3)** · fe · M · planned

Fáze 2, uzávěrka 2026-11-04.

FullCalendar měsíc/týden, filtry budova/místnost/moje, klik → detail akce.

**Rozsah:** `apps/web/src/features/calendar`.

**Dokončit po:** [WP-FE-01](BACKLOG.md#wp-fe-01).

**Pro připojení ke skutečnému API:** [WP-B-15](BACKLOG.md#wp-b-15).

**Přijetí:**

- FullCalendar měsíc/týden, filtry budova/místnost/moje, klik → detail akce.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-13

**Seznam a detail akce + přihlášení (UC4)** · fe · M · review

Fáze 2, uzávěrka 2026-11-04.

Seznam a detail nad přijatými B-12 a B-14: URL filtry, serverové stránkování, rezervace s pražskými časy, přihlášení a odhlášení, čekací listina a chybové stavy. Zápisy ověřené proti skutečnému API. Čeká na nezávislé review.

**Rozsah:** `apps/web/src/features/events/EventsPage.tsx`, `apps/web/src/features/events/EventDetailPage.tsx`, `apps/web/src/features/events/EventRegistration.tsx`, `apps/web/src/features/events/event-view.ts`, `docs/FE-13.md`.

**Dokončit po:** [WP-FE-01](BACKLOG.md#wp-fe-01).

**Pro připojení ke skutečnému API:** [WP-B-12](BACKLOG.md#wp-b-12), [WP-B-14](BACKLOG.md#wp-b-14).

**Přijetí:**

- EventsPage + EventDetailPage, přihlásit/odhlásit, stav čekací listiny.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-14

**Dashboard „Moje“** · fe · M · planned

Fáze 2, uzávěrka 2026-11-04.

Moje nadcházející akce, rezervace se stavem, přihlášky, nepřečtené notifikace.

**Rozsah:** `apps/web/src/features/dashboard`.

**Dokončit po:** [WP-FE-01](BACKLOG.md#wp-fe-01).

**Pro připojení ke skutečnému API:** [WP-B-12](BACKLOG.md#wp-b-12).

**Přijetí:**

- Moje nadcházející akce, rezervace se stavem, přihlášky, nepřečtené notifikace.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-10

**MCP čtecí nástroje** · ai · M · planned

Fáze 2, uzávěrka 2026-11-04.

MCP čtení: search_rooms/list_buildings/get_room_detail/get_room_schedule existují; A-01 PoC doplňuje find_available_rooms a check_conflicts přes skutečné REST se shared schématy a tokenem uživatele. Stále chybí list_events, get_event a list_my_reservations po dokončení jejich API, proto A-10 není celé hotové. get_history bude A-23 po implementaci auditu.

**Rozsah:** `apps/mcp/src/`, `apps/api/src/modules/ai/`.

**Dokončit po:** [WP-B-10](BACKLOG.md#wp-b-10).

**Přijetí:**

- MCP čtení: list_buildings/get_room_detail/get_room_schedule existují; doplnit find_available_rooms, check_conflicts, list_events, get_event, list_my_reservations. Schémata a výstupy ze shared, token a oprávnění uživatele, chyby API srozumitelně. get_history bude A-23 po implementaci auditu.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-11

**Backend AI modul – agent + MCP klient + streaming** · ai · M · review

Fáze 2, uzávěrka 2026-11-04.

Implementován čtecí backend POST /ai/chat se skutečným HTTP MCP, tokenem uživatele, SSE, omezenou historií, limity a abort. Aktualizován podle přijatého PoC #79 a masteru s B-12/I-02/I-03; sdílený ai-core zachovává pravidlo zdroje pouze z coverage.source a regresi prázdných neověřených výsledků. Řízené HTTP/MCP/REST/DB integrace i vybrané živé Gemini dotazy ověřeny; nové nezávislé review a zbývající podmínky závislostí jsou nutné před dokončením celého balíčku. Viz docs/AI-AGENT.md a docs/AI-LIVE-VERIFICATION.md. Zápisy a webový panel zůstávají jiným balíčkům.

**Rozsah:** `apps/mcp/src/`, `apps/api/src/modules/ai/`.

**Dokončit po:** [WP-A-01](BACKLOG.md#wp-a-01), [WP-A-10](BACKLOG.md#wp-a-10), [WP-A-22](BACKLOG.md#wp-a-22).

**Přijetí:**

- Backend agent -> náš MCP Streamable HTTP -> REST se stejným uživatelem, SSE dle AiStreamEventSchema. Každý požadavek vlastní klient/token, timeout a limit tool kroků. Read-only dotaz umí pracovat s coverage a vysvětlit skutečná data. Zápisy pouze přes návrhy AiAction.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-12

**Chat panel na FE (UC7)** · ai · M · review

Fáze 2, uzávěrka 2026-11-04.

Implementovaný AiChatPanel nad existujícím SSE kontraktem: vlastní useAiChat, postupné zprávy, nástroje a validované karty, coverage, stop/reset, izolace účtů a klávesnice. Backend #85 je přijatý; panel je aktualizovaný na master a čeká na kontrolu výsledné revize. DOM, transport, skutečná DB integrace a browser se skutečným API/řízeným modelem ověřeny; historický živý běh a dnešní nedostupnost Gemini jsou odlišené v docs/AI-CHAT.md. Vlastní hook byl přijat v dřívějším kolegiálním review.

**Rozsah:** `apps/web/src/features/ai-chat/`, `apps/api/src/modules/ai/`.

**Dokončit po:** [WP-A-11](BACKLOG.md#wp-a-11).

**Přijetí:**

- AiChatPanel: streaming zpráv (useChat), zobrazení volaných nástrojů a výsledků (např. karty místností).
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-13

**Systémový prompt a práce s časem** · ai · S · review

Fáze 2, uzávěrka 2026-11-04.

Český časový kontext a aktuální týden se připojují k HTTP agentovi při každém dotazu. Lokální resolve_local_time validuje upřesněný jednodenní termín přes shared převod do UTC a odmítá nejasné DST hodiny. Hraniční unit testy, řízená MCP/REST integrace i vybrané živé české dotazy ověřeny; přijetí a review zbývají. Viz docs/AI-TIME.md a docs/AI-LIVE-VERIFICATION.md.

**Rozsah:** `apps/mcp/src/`, `apps/api/src/modules/ai/`.

**Dokončit po:** [WP-A-11](BACKLOG.md#wp-a-11).

**Přijetí:**

- Čeština, dnešní datum a týden v promptu, převod „ve středu 13–16“ na ISO interval, pravidla (zápis jen s potvrzením). Sada testovacích dotazů.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-20

**Schvalovací workflow rezervací (UC6)** · be · S · review

Fáze 3, uzávěrka 2026-11-25.

approve/reject s důvodem, jen SPACE_MANAGER, emit reservation.approved/rejected.

**Rozsah:** `apps/api/src/modules/reservations/`.

**Dokončit po:** [WP-B-13](BACKLOG.md#wp-b-13).

**Přijetí:**

- approve/reject s důvodem, jen SPACE_MANAGER, emit reservation.approved/rejected.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-21

**Změna rezervace + alternativy (UC5)** · be · M · planned

Fáze 3, uzávěrka 2026-11-25.

PATCH /reservations/:id s kontrolou konfliktů; GET /reservations/:id/alternatives (jiná místnost ve stejný čas / stejná místnost jindy). Emit reservation.changed.

**Rozsah:** `apps/api/src/modules/reservations/`.

**Dokončit po:** [WP-B-10](BACKLOG.md#wp-b-10), [WP-B-13](BACKLOG.md#wp-b-13).

**Přijetí:**

- PATCH /reservations/:id s kontrolou konfliktů; GET /reservations/:id/alternatives (jiná místnost ve stejný čas / stejná místnost jindy). Emit reservation.changed.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-22

**Blokace místností (výpadek) a zasažené rezervace** · be · M · planned

Fáze 3, uzávěrka 2026-11-25.

CRUD /room-blocks, nalezení kolidujících rezervací, emit room.blocked s jejich seznamem (→ notifikace s alternativami).

**Rozsah:** `apps/api/src/modules/reservations/`.

**Dokončit po:** [WP-B-13](BACKLOG.md#wp-b-13).

**Přijetí:**

- CRUD /room-blocks, nalezení kolidujících rezervací, emit room.blocked s jejich seznamem (→ notifikace s alternativami).
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-23

**Notifikace – in-app + e-mail do Mailpitu** · be · M · planned

Fáze 3, uzávěrka 2026-11-25.

In-app Notification, read/read-all, explicitní /events/:id/notify a e-mail do Mailpitu. Typované události až po commitu. Při selhání SMTP zachovat uloženou notifikaci a umožnit opakování. Zprávy bez duplicit; přístup jen ke svým. Nikdy nevracet úspěch, pokud uložení zprávy selhalo.

**Rozsah:** `apps/api/src/modules/notifications/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- In-app Notification, read/read-all, explicitní /events/:id/notify a e-mail do Mailpitu. Typované události až po commitu. Při selhání SMTP zachovat uloženou notifikaci a umožnit opakování. Zprávy bez duplicit; přístup jen ke svým. Nikdy nevracet úspěch, pokud uložení zprávy selhalo.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-24

**Audit – historie změn (USER/AI/SYSTEM)** · be · M · planned

Fáze 3, uzávěrka 2026-11-25.

Implementovat navržené AuditService.record(tx, actor, změna). Audit musí vzniknout v transakci se zdrojovou změnou; nikoli posluchačem EventEmitter. actorType AI nastavuje pouze server při potvrzeném AiAction, nikoli X-Actor-Type. GET /audit jen vlastní související entity, admin všechny; test úniku historie.

**Rozsah:** `apps/api/src/modules/audit/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Audit commitne/rollbackne společně se zdrojovou změnou, cizí historie je nedostupná a klientská hlavička nemůže podvrhnout AI aktéra.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-B-25

**Správa uživatelů a rolí (admin API)** · be · S · planned

Fáze 3, uzávěrka 2026-11-25.

GET /users, PATCH /users/:id (role).

**Rozsah:** `apps/api/src/modules/users/`.

**Dokončit po:** [WP-B-02](BACKLOG.md#wp-b-02).

**Přijetí:**

- GET /users, PATCH /users/:id (role).
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-20

**Fronta schvalování (UC6)** · fe · M · review

Fáze 3, uzávěrka 2026-11-25.

ApprovalsPage: seznam PENDING, detail konfliktů, schválit/zamítnout s důvodem.

**Rozsah:** `apps/web/src/features/approvals`.

**Dokončit po:** [WP-B-20](BACKLOG.md#wp-b-20).

**Pro připojení ke skutečnému API:** [WP-B-20](BACKLOG.md#wp-b-20).

**Přijetí:**

- ApprovalsPage: seznam PENDING, detail konfliktů, schválit/zamítnout s důvodem.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-21

**Změna rezervace a výběr alternativ (UC5)** · fe · M · planned

Fáze 3, uzávěrka 2026-11-25.

Dialog změny času/místnosti, seznam alternativ, potvrzení.

**Rozsah:** `apps/web/src/features/events`.

**Dokončit po:** [WP-B-21](BACKLOG.md#wp-b-21).

**Pro připojení ke skutečnému API:** [WP-B-21](BACKLOG.md#wp-b-21).

**Přijetí:**

- Dialog změny času/místnosti, seznam alternativ, potvrzení.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-22

**Notifikační centrum (UC9)** · fe · S · planned

Fáze 3, uzávěrka 2026-11-25.

Zvoneček s počtem nepřečtených, NotificationsPage, označit přečtené.

**Rozsah:** `apps/web/src/features/notifications`.

**Dokončit po:** [WP-B-23](BACKLOG.md#wp-b-23).

**Pro připojení ke skutečnému API:** [WP-B-23](BACKLOG.md#wp-b-23).

**Přijetí:**

- Zvoneček s počtem nepřečtených, NotificationsPage, označit přečtené.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-23

**Historie změn (UC8)** · fe · M · planned

Fáze 3, uzávěrka 2026-11-25.

Timeline na detailu akce + globální AuditPage s filtry, odlišení akcí AI.

**Rozsah:** `apps/web/src/features/audit`.

**Dokončit po:** [WP-B-24](BACKLOG.md#wp-b-24).

**Pro připojení ke skutečnému API:** [WP-B-24](BACKLOG.md#wp-b-24).

**Přijetí:**

- Timeline na detailu akce + globální AuditPage s filtry, odlišení akcí AI.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-24

**Administrace (UC10)** · fe · M · planned

Fáze 3, uzávěrka 2026-11-25.

Uživatelé a role, stav/ruční spuštění STAG sync, blokace místností.

**Rozsah:** `apps/web/src/features/admin`.

**Dokončit po:** [WP-B-22](BACKLOG.md#wp-b-22), [WP-B-25](BACKLOG.md#wp-b-25), [WP-I-04](BACKLOG.md#wp-i-04).

**Pro připojení ke skutečnému API:** [WP-B-22](BACKLOG.md#wp-b-22), [WP-B-25](BACKLOG.md#wp-b-25), [WP-I-04](BACKLOG.md#wp-i-04).

**Přijetí:**

- Uživatelé a role, stav/ruční spuštění STAG sync, blokace místností.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-20

**MCP návrhy základních zápisových akcí** · ai · M · review

Fáze 2, uzávěrka 2026-11-04.

POST /ai/actions a čtyři MCP návrhy navazují na společný AiDraftActions z #112, stejný přepínač AI návrhů, vlastníka, expiraci a resolver. Shared kontrakt rozlišuje potvrditelné CREATE_EVENT/PLAN_RESERVATION od pouze návrhových CREATE_RESERVATION/CANCEL_RESERVATION/REGISTER_FOR_EVENT, jejichž confirm vrací 409 bez doménového zápisu. Vytvoření návrhu nic neprovede. Regrese ověřuje chatový koncept i rezervaci a REST koncept s auditem AI; viz docs/AI-ACTIONS.md. PR #113 navazuje na master po #112/#127 a čeká na nové review/CI; koordinace A-10 / #33 zůstává.

**Rozsah:** `apps/mcp/src/`, `apps/api/src/modules/ai/`.

**Dokončit po:** [WP-B-13](BACKLOG.md#wp-b-13), [WP-B-14](BACKLOG.md#wp-b-14), [WP-A-10](BACKLOG.md#wp-a-10).

**Přijetí:**

- create_event, create_reservation, cancel_reservation, register_for_event vracejí persistovaný návrh AiAction, nic samovolně nemění. Doplnit POST /ai/actions pro návrhy a shared kontrakt v koordinovaném PR. Platnost 10 minut, vlastník a validované AiOperationSchema. Čtecí tools zůstávají bez potvrzení.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-21

**Potvrzování AI akcí (human-in-the-loop)** · ai · M · planned

Fáze 2, uzávěrka 2026-11-04.

Mezikrok na #113 přidává potvrzení CREATE_RESERVATION z REST/MCP přes společný resolver a ReservationsService.createInTransaction, aktuální práva, pokrytí, kapacitu, konflikty, audit AI a atomické EXECUTED. Karta načte autorizovaný souhrn akce/místnosti, ukáže pražský čas a poznámku a při chybě blokuje potvrzení. Regrese ověřuje stejný i rozdílné souběžné návrhy, PENDING/CONFIRMED a rollback chyby auditu; viz docs/AI-ACTIONS.md. Čeká na review/CI. CANCEL_RESERVATION a REGISTER_FOR_EVENT jsou dál pouze návrhy, proto A-21 není celé dokončené.

**Rozsah:** `apps/web/src/features/ai-chat/`, `apps/api/src/modules/ai/`.

**Dokončit po:** [WP-A-12](BACKLOG.md#wp-a-12), [WP-A-20](BACKLOG.md#wp-a-20).

**Přijetí:**

- Karta návrhu Potvrdit/Zrušit. Server znovu ověří vlastníka, PROPOSED stav, expiraci, současnou roli, kapacitu a konflikt. Atomické provedení s AiAction stavem a auditem AI; opakované potvrzení neprovede zápis podruhé. Selhání vrací důvod a žádnou částečnou změnu. Integrace testuje dva současné confirm.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-22

**MCP Streamable HTTP s izolací tokenů a návodem** · ai · S · done

Fáze 1, uzávěrka 2026-10-28.

HTTP režim ověřuje Bearer token přes GET /auth/me, pro každý požadavek zakládá samostatného klienta a nepřebírá demo přihlášení. Souběžné požadavky A/B zůstávají oddělené. Stdio a Inspector zůstávají. Zápisové nástroje HTTP režim nepřidává.

**Rozsah:** `apps/mcp/src/`, `apps/api/src/modules/ai/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- HTTP režim ověřuje Bearer token přes GET /auth/me, pro každý požadavek zakládá samostatného klienta a nepřebírá demo přihlášení. Souběžné požadavky A/B zůstávají oddělené. Stdio a Inspector zůstávají. Zápisové nástroje HTTP režim nepřidává.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-Q-01

**Unit testy availability engine a konfliktů** · qa · M · review

Fáze 1, uzávěrka 2026-10-28.

Unit testy sdílených pravidel, času Praha a mock smluv; skutečné HTTP/PostgreSQL testy filtrování, řazení, všech zdrojů konfliktů, soukromí a autorizovaného ignorování rezervace. Navazuje na existující testy STAG, časových hranic a DB souběhu. Implementováno společně s B-10/B-11; čeká na review.

**Rozsah:** `packages/shared/src/*.test.ts`, `apps/web/src/features/search/search-time.test.ts`, `apps/web/src/mocks/availability.test.ts`, `scripts/availability-integration.mjs`, `scripts/test-api-integration.mjs`.

**Dokončit po:** [WP-B-10](BACKLOG.md#wp-b-10), [WP-B-11](BACKLOG.md#wp-b-11).

**Přijetí:**

- Testy doprovázejí implementaci: dotyk intervalů, souběh, kapacita, neověřené/staré pokrytí, schvalovaná místnost, přesun ignorující vlastní rezervaci. Navázat na existující sdílené a STAG testy.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-Q-02

**Integrační testy API** · qa · M · planned

Fáze 2, uzávěrka 2026-11-04.

Rozšířit existující izolované integrační ověření migrací, seed idempotence, auth/RBAC, obsazenosti a DB constraintů o nové rezervace a přihlášky. Dvě současné rezervace a dvě poslední přihlášky; cizí DRAFT a historie nesmějí uniknout.

**Rozsah:** `scripts/test-api-integration.mjs`, `tests/integration/`.

**Dokončit po:** [WP-B-13](BACKLOG.md#wp-b-13), [WP-B-14](BACKLOG.md#wp-b-14).

**Přijetí:**

- Rozšířit existující izolované integrační ověření migrací, seed idempotence, auth/RBAC, obsazenosti a DB constraintů o nové rezervace a přihlášky. Dvě současné rezervace a dvě poslední přihlášky; cizí DRAFT a historie nesmějí uniknout.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-Q-03

**E2E testy (Playwright) hlavních UC** · qa · M · planned

Fáze 2, uzávěrka 2026-11-04.

Průběžný Playwright smoke ručního scénáře proti běžícímu API, žádná závislost na placeném LLM v CI. Login, vyhledání, vytvoření, přihláška; po B-20 přidat schvalování, po A-21 potvrzení návrhu s kontrolovaným providerem.

**Rozsah:** `scripts/test-api-integration.mjs`, `playwright.config.mjs`, `tests/e2e/`.

**Dokončit po:** [WP-FE-11](BACKLOG.md#wp-fe-11).

**Přijetí:**

- Průběžný Playwright smoke ručního scénáře proti běžícímu API, žádná závislost na placeném LLM v CI. Login, vyhledání, vytvoření, přihláška; po B-20 přidat schvalování, po A-21 potvrzení návrhu s kontrolovaným providerem.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-Q-04

**Demo data a skript ukázkového scénáře** · qa · S · done

Fáze 1, uzávěrka 2026-10-28.

Fixture seed funguje bez internetu a obsahuje ověřenou nekolidující demo akci. Sepsat scénář v DEMO.md s přesnými termíny v pokrytí; připravit pozdější výpadek a alternativy. Demo musí jasně ukázat LIVE/FIXTURE a ruční i AI cestu.

**Rozsah:** `apps/api/prisma/seed.ts`, `fixtures/demo/scenario.json`, `docs/DEMO.md`, `scripts/test-api-integration.mjs`, `scripts/demo-integration.mjs`, `tests/offline-seed.mjs`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Fixture seed funguje bez internetu a obsahuje ověřenou nekolidující demo akci. Sepsat scénář v DEMO.md s přesnými termíny v pokrytí; připravit pozdější výpadek a alternativy. Demo musí jasně ukázat LIVE/FIXTURE a ruční i AI cestu.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-FE-30

**UI polish, responzivita, přístupnost** · fe · M · planned

Fáze 4, uzávěrka 2026-12-09.

Sjednocení vzhledu, mobilní zobrazení, klávesnice, čeština všude.

**Rozsah:** `apps/web/src/components/ui`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Sjednocení vzhledu, mobilní zobrazení, klávesnice, čeština všude.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-O-01

**Produkční Docker build a spuštění jedním příkazem** · ops · M · planned

Fáze 4, uzávěrka 2026-12-09.

Dockerfile pro api/web/mcp, compose profil `full`, volitelně nasazení (Render/Railway).

**Rozsah:** `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `package.json`, `pnpm-lock.yaml`, `apps/api/package.json`, `apps/api/Dockerfile`, `apps/web/Dockerfile`, `apps/web/nginx.conf`, `apps/mcp/Dockerfile`, `apps/mcp/src/http.ts`, `scripts/`, `docs/05-infrastructure/`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Dockerfile pro api/web/mcp, compose profil `full`, volitelně nasazení (Render/Railway).
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-D-07

**Prezentace pro business zadavatele + nácvik dema** · doc · M · planned

Fáze 4, uzávěrka 2026-12-09.

Slidy: problém, řešení, architektura, živé demo (ruční i AI), přínosy.

**Rozsah:** `docs/presentation`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Slidy: problém, řešení, architektura, živé demo (ruční i AI), přínosy.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-D-08

**README, uživatelská příručka, finální dokumentace** · doc · S · planned

Fáze 4, uzávěrka 2026-12-09.

Aktualizace všech docs, návod k instalaci a použití.

**Rozsah:** `docs/USER-GUIDE.md`.

**Dokončit po:** bez závislostí.

**Přijetí:**

- Aktualizace všech docs, návod k instalaci a použití.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.

## WP-A-23

**Operativní AI nástroje a historie** · ai · M · planned

Fáze 3, uzávěrka 2026-11-25.

Doplnit get_history a find_alternatives (čtení), change_reservation a notify_attendees (potvrzované návrhy). Ukázat výpadek -> alternativu -> potvrzení přesunu -> upozornění účastníků. Využít stejné služby, práva, konflikty a audit jako ruční UI.

**Rozsah:** `apps/mcp/src/`, `apps/api/src/modules/ai/`.

**Dokončit po:** [WP-A-21](BACKLOG.md#wp-a-21), [WP-B-21](BACKLOG.md#wp-b-21), [WP-B-23](BACKLOG.md#wp-b-23), [WP-B-24](BACKLOG.md#wp-b-24).

**Přijetí:**

- Doplnit get_history a find_alternatives (čtení), change_reservation a notify_attendees (potvrzované návrhy). Ukázat výpadek -> alternativu -> potvrzení přesunu -> upozornění účastníků. Využít stejné služby, práva, konflikty a audit jako ruční UI.
- Změněný kontrakt má předem sjednaný tvar; mock i klient odpovídají skutečnému API.
- PR uvádí ověřený scénář včetně chyby/oprávnění; pnpm check prochází a příslušné integrační testy jsou zelené.
