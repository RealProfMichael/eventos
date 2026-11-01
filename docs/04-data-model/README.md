# 04 – Datový model

> Pracovní balíček: **WP-D-05**. Autoritativní model je `apps/api/prisma/schema.prisma`; migrace jsou součást repa. Enumy odpovídají `packages/shared/src/enums.ts`. DTO se mapuje explicitně, nedávej Prisma entity přímo klientovi.

| Dokument                     | Obsah                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------ |
| tento soubor                 | přehledové ERD, principy modelu, co hlídá databáze, jak model měnit                  |
| [entities.md](entities.md)   | ERD s atributy po doménách, popis entit, vazby a mazání                              |
| [states.md](states.md)       | stavy a přechody (akce, rezervace, přihláška, AI návrh, synchronizace, pokrytí)      |
| [integrity.md](integrity.md) | omezení v databázi, indexy a **mezery mezi modelem a pravidly** k řešení v balíčcích |

Pravidla, která model podporuje, jsou závazná v [DOMAIN](../DOMAIN.md). Rozhodnutí o souběhu a konzistenci je v [ADR-002](../adr/002-concurrency-and-consistency.md).

## Přehled

```mermaid
erDiagram
  Building ||--o{ Room : "obsahuje"
  Room ||--o{ ScheduleSlot : "zdroj STAG"
  ScheduleSlot ||--o{ ScheduleOccurrence : "výskyt"
  Room ||--o{ ScheduleOccurrence : "obsazeno"
  Room ||--o{ RoomBlock : "výpadek"
  Room ||--o{ Reservation : "rezervace"
  User ||--o{ RoomBlock : "vytvořil"
  User ||--o{ Event : "organizuje"
  Event ||--o{ Reservation : "má (historie)"
  User ||--o{ Reservation : "žádá"
  User |o--o{ Reservation : "rozhoduje"
  Event ||--o{ Registration : "přihlášky"
  User ||--o{ Registration : "účast"
  User ||--o{ Notification : "zprávy"
  User |o--o{ AuditLog : "aktér"
  User ||--o{ AiAction : "návrhy"
```

`SyncRun` nemá žádnou vazbu (je to samostatný diagnostický záznam). `AuditLog` odkazuje na měněnou entitu **polymorfně** (`entityType` + `entityId`, bez cizího klíče).

## Principy modelu

Room má kapacitu, vybavení, aktivitu, schvalovací pravidlo a úplné nebo prázdné pokrytí rozvrhu. Import neupravuje lokální rezervace. ScheduleSlot uchovává `sourceKey`, druh R/J/Z/G, volitelná externí ID a surový zdroj; ScheduleOccurrence představuje konkrétní UTC interval. Unikátní `(slotId,startsAt)` zabraňuje duplikaci při opakovaném importu.

Živý katalog I-02 uchovává také `Room.validFrom/validTo`: pražské datumy provozu převede na UTC interval s výlučným koncem. Ověřené pokrytí se omezí tímto intervalem i pro budoucí hledání. Nullable hranice zachovají dosavadní chování místností bez těchto údajů. Pravidla aktivace, aliasů a zachování rezervací popisuje [import katalogu](../STAG-CATALOG.md).

Event odděluje obsah/stav od Reservation a Registration. Jedna akce má nejvýše jednu aktivní rezervaci v základním workflow; historické rezervace se zachovávají. Přihláška je jedinečná pro akci a uživatele, zrušený záznam může být znovu aktivován se změněným časem vstupu do fronty. FIFO je `createdAt,id`.

AuditLog zaznamenává aktéra a změnu ve zdrojové transakci. Notification ukládá přečtení a doručení e-mailu. SyncRun diagnostikuje běhy importu. AiAction ukládá validovanou operaci jako JSON, vlastníka, stav a expiraci; model sám dosud neprovádí potvrzení, to implementuje A-21.

Identita místnosti je `(buildingId,code)`. Externí `stagId` není unikátní: skutečný katalog obsahuje dva kódy se stejným identifikátorem. Živý import I-02 musí případné aliasy vyřešit nebo zachovat jako neověřené pro rezervaci; nesmí slepě považovat společný identifikátor za dvě nezávislé fyzické místnosti.

**Čas akce není v `Event`.** Akce nemá vlastní začátek ani konec; čas určuje její aktivní rezervace (PENDING nebo CONFIRMED). Zrušené a zamítnuté rezervace tvoří historii.

## Co hlídá databáze

- Nezáporná fyzická kapacita, kladné očekávané/limitní počty účastníků.
- Uspořádané intervaly výskytů, blokací a rezervací.
- Úplné a uspořádané pokrytí rozvrhu včetně zdroje a času synchronizace.
- Žádný překryv PENDING/CONFIRMED rezervací ve stejné místnosti, s povoleným dotykem hranic.
- Jedinečná identita místnosti, zdrojové položky, výskytu a přihlášky.
- Povolené hodnoty stavu `AiAction`.

Mezi různými tabulkami hlídají konflikty business služby pod společnými zámky. Publikace akce, vlastnictví a kapacita přihlášek se také kontrolují v transakci, ne jen ve formuláři. Úplný výčet včetně toho, co databáze **nehlídá**, je v [integrity.md](integrity.md).

## Demo data

`pnpm db:seed` vytvoří pět uživatelů (admin, správce, organizátor a dva členové), budovy a místnosti z `fixtures/stag`, rozvrhové výskyty osmi místností a ukázkovou akci „Hackathon FIM 2026“ s potvrzenou rezervací a jednou přihláškou. Seed je lokální demo nástroj.

## Jak změnit model

Předem oznámit rozsah změny v Issue, domluvit shared DTO, vytvořit `pnpm db:migrate --name <popis>`, zkontrolovat SQL a přidat smysluplnou migraci k PR. Existující migrace nepřepisovat po nasazení. PostgreSQL constraints nepopsatelné Prismou zachovat jako vlastní SQL. Čerstvou DB i aktualizaci ověřit integračním testem; kolegové použijí `pnpm db:deploy`.
