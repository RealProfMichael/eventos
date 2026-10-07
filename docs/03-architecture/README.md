# 03 – Architektura

EventOS je TypeScript monorepo: React SPA, NestJS modulární API, samostatný MCP server a sdílené schéma. [Kontext a toky MCP](../ARCHITECTURE.md) a [ADR](../adr/001-tech-stack.md) vysvětlují technologické rozhodnutí.

## Hranice modulů

| Modul         | Zodpovědnost                             | Hlavní spolupráce                         |
| ------------- | ---------------------------------------- | ----------------------------------------- |
| auth/users    | identita, role, správa účtů              | globální guards + objektové politiky      |
| catalog       | budovy, místnosti, agregovaná obsazenost | čtení vlastní DB                          |
| stag-sync     | klient, mapování, import a pokrytí       | STAG -> katalog/rozvrhy                   |
| availability  | kandidáti, mezery a vysvětlení konfliktů | katalog, stejné kontroly pro rezervace/AI |
| events        | obsah a stavy akcí, kalendář, dashboard  | rezervace a přihlášky                     |
| reservations  | žádosti, schválení, změny, blokace       | availability + transakce                  |
| registrations | kapacita, přihlášky a FIFO fronta        | transakce nad akcí                        |
| audit         | historie v transakci                     | přijatý TransactionClient a ActorContext  |
| notifications | in-app zprávy a doručení                 | typované události po commitu              |
| ai            | návrhy, agent, confirm a stream          | vlastní MCP + stejné business služby      |

Controller parsuje vstup a předá ověřeného uživatele; service provádí pravidla. `.module.ts` skládá závislosti a exportuje službu. Jiný modul volá exportované business API, nesahá do cizích interních helperů. Novou třídu zapoj v malém PR, velkou službu rozděl podle konkrétního workflow.

## Transakce a souběh

V `common/prisma/resource-locks.ts` je společný wrapper pro transakční advisory zámky. Klíče jsou `event:<id>`, `room:<id>`, `ai-action:<id>`; řadí se před získáním, aby přesun dvou místností nezpůsobil deadlock. Všichni autoři dodržují stejné názvy.

Rezervace zamkne akci i místnost, přesun starou i novou místnost, blokace/sync místnost a přihláška akci. Potom pod zámkem znovu načte údaje a provede validaci a zápis. DB exclusion constraint navíc odmítne překryv dvou PENDING/CONFIRMED rezervací. Samotný constraint neřeší konflikt rezervace s rozvrhem nebo blokací; proto je společný zámek povinný i pro synchronizaci.

Služby přijímají volitelný `Prisma.TransactionClient`, aby confirm AI, ruční změna, audit a související entity mohly sdílet jednu transakci. Nevytvářej vnořené samostatné transakce. HTTP volání STAG/LLM/SMTP probíhá mimo databázové zámky. Na DB konflikt vrať čitelnou 409, ne detail databáze.

Audit commitne společně s hlavní změnou. `DomainEvent` se publikuje až po úspěšném commitu, payload i aktér jsou typované ve shared. Notifikace potřebují uložený záznam/retry, samotný paměťový EventEmitter není spolehlivá doručovací fronta. To je součást dokončení B-23.

## Bezpečnost a ověřitelnost

JWT pouze potvrzuje identitu; aktuální role přichází z DB. Object policy platí i pro přímé REST, MCP a confirm. Zod je vstupní validace, nikoli autorizace. Chyby mají jeden HTTP filtr a Swagger jednu smlouvu. MSW vrací jasnou 501, dokud příslušný mock neexistuje. CI doprovází vývoj, není poslední fáze před odevzdáním.

Neimplementované služby jsou označené `TODO(WP-…)`; odstraní se až s funkčním scénářem. Bez API klíče má ruční systém zůstat plně použitelný; výpadek AI nesmí blokovat ruční cestu.
