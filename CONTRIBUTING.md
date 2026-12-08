# Jak spolupracujeme

Příspěvky organizujeme po pracovních balíčcích. Patron oblasti pomáhá s návrhem a review. Jeden balíček může vyžadovat změny v několika částech aplikace.

## Jeden postup pro každý úkol

1. Vyber otevřené [Issue](https://github.com/RealProfMichael/eventos/issues) bez řešitele. Přiřaď se a napiš první ověřitelný výsledek. Závislosti v [backlogu](docs/BACKLOG.md) určují podmínky dokončení; UI může začít proti mockům.
2. Aktualizuj `master` a vytvoř větev `feat/wp-b-10-search` nebo `fix/wp-fe-02-login`. Přímé push do `master` tým nepoužívá.
3. Implementuj jeden krok v souborech balíčku. Frontend přidá vlastní mock soubor; backend oddělí controller od service; MCP přidá samostatný tool soubor. `catalog` je příklad funkčního backend modulu.
4. Spusť `pnpm check` a příslušné integrační testy. Ověř i chybový scénář nebo zákaz cizího přístupu. Pro jednoduchý textový či vizuální detail nepřidávej test kopírující implementaci.
5. Pošli malé PR do `master`: co funguje, jak ověřit, známá omezení, `Closes #číslo` až při dokončení celého balíčku. Na mezikrok použij `Refs #číslo`.
6. Kolega zkontroluje PR a zelené CI. Autor zapracuje připomínky; vedoucí/pověřený člen provede squash merge. Samotný autor si vlastní PR neschvaluje. Po merge smaž pracovní větev.

Při prvním PR přidej vlastní soubor `docs/team/<github-login>.md` podle [šablony](docs/team/PROFILE-TEMPLATE.md). Do týmového profilu uváděj pouze informace určené ke sdílení.

Praktický postup kontroly, checklist a zápis nálezů jsou v [návodu pro code review](docs/CODE-REVIEW.md).

## Jak omezit čekání a konflikty

Sdílený kontrakt je v `packages/shared/src/contracts.ts` a připojených Zod schématech. Nejprve sjednej request/response a pošli malý integrační PR. Potom frontend, backend a MCP mohou pokračovat nezávisle. Mock musí odpovídat smlouvě, jinak odložený problém objevíme až při propojení.

Úpravy `contracts.ts`, `schema.prisma`, routeru, registrace modulů/tools a konfigurace předem oznam v Issue. Jednu migraci vytváří jeden člověk; ostatní použijí `db:deploy` po aktualizaci větve. Needituj už použitou migraci. Závislé balíčky se přijímají až po propojení se skutečným API.

Práce se stejným `reservations.service.ts` se rozdělí na helpery (`reservation-conflicts.ts`, `reservation-decisions.ts`, `room-blocks.service.ts`) a krátké integrační PR. Nest module skládá závislosti, neobsahuje business logiku. Nezaváděj druhou implementaci kontroly konfliktů pro AI.

## Kdy je balíček hotový

- Je splněný jeho konkrétní výsledek v backlogu a funguje ve skutečném systému; samotný mock nestačí.
- UI řeší načítání, prázdný výsledek, chybu a nedostatečné oprávnění.
- Kontrakt, Swagger, mock a klient souhlasí; přímý REST i AI mají stejná pravidla.
- Relevantní ověření zahrnuje hraniční případ; CI je zelené.
- Dokumentace a demo odpovídají chování, PR má review.

## GitHub a plán

Repo i výchozí větev už existují: `RealProfMichael/eventos`, `master`. Issues mají stabilní prefix `WP-…`. Jediný zdroj zadání je `scripts/work-packages.json`; po úpravě spusť `pnpm plan:generate`. `pnpm plan:check` hlídá cykly, termíny, odkazy a známá TODO. `pnpm issues:dry-run -- --sync` ukáže změny; `pnpm issues:sync` aktualizuje automatickou část Issues a zachová ručně přidané poznámky i řešitele.

Za zdroj přiřazení a průběhu práce slouží GitHub Issues a navázané PR. Před sloučením zkontroluj schválení kolegou a úspěšné CI.
