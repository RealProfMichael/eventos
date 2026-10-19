# 04 – Datový model

Autoritativní model je `apps/api/prisma/schema.prisma`; migrace jsou součást repa. Enumy odpovídají `packages/shared/src/enums.ts`. DTO se mapuje explicitně, nedávej Prisma entity přímo klientovi.

```mermaid
erDiagram
  Building ||--o{ Room : obsahuje
  Room ||--o{ ScheduleSlot : zdroj
  ScheduleSlot ||--o{ ScheduleOccurrence : vyskyt
  Room ||--o{ RoomBlock : vypadek
  Room ||--o{ Reservation : rezervace
  User ||--o{ Event : organizuje
  Event ||--o{ Reservation : historie
  Event ||--o{ Registration : prihlaseni
  User ||--o{ Registration : ucast
  User ||--o{ Notification : zpravy
  User ||--o{ AuditLog : akter
  User ||--o{ AiAction : navrh
```

Room má kapacitu, vybavení, aktivitu, schvalovací pravidlo a úplné nebo prázdné pokrytí rozvrhu. Import neupravuje lokální rezervace. ScheduleSlot uchovává `sourceKey`, druh R/J/Z/G, volitelná externí ID a surový zdroj; ScheduleOccurrence představuje konkrétní UTC interval. Unikátní `(slotId,startsAt)` zabraňuje duplikaci při opakovaném importu.

Živý katalog I-02 uchovává také `Room.validFrom/validTo`: pražské datumy provozu převede na UTC interval s výlučným koncem. Ověřené pokrytí se omezí tímto intervalem i pro budoucí hledání. Nullable hranice zachovají dosavadní chování místností bez těchto údajů. Pravidla aktivace, aliasů a zachování rezervací popisuje [import katalogu](../STAG-CATALOG.md).

Event odděluje obsah/stav od Reservation a Registration. Jedna akce má nejvýše jednu aktivní rezervaci v základním workflow; historické rezervace se zachovávají. Přihláška je jedinečná pro akci a uživatele, zrušený záznam může být znovu aktivován se změněným časem vstupu do fronty. FIFO je `createdAt,id`.

AuditLog zaznamenává aktéra a změnu ve zdrojové transakci. Notification ukládá přečtení a doručení e-mailu. SyncRun diagnostikuje běhy importu. AiAction ukládá validovanou operaci jako JSON, vlastníka, stav a expiraci; model sám dosud neprovádí potvrzení, to implementuje A-21.

Identita místnosti je `(buildingId,code)`. Externí `stagId` není unikátní: skutečný katalog obsahuje dva kódy se stejným identifikátorem. Živý import I-02 musí případné aliasy vyřešit nebo zachovat jako neověřené pro rezervaci; nesmí slepě považovat společný identifikátor za dvě nezávislé fyzické místnosti.

## Co hlídá databáze

- Nezáporná fyzická kapacita, kladné očekávané/limitní počty účastníků.
- Uspořádané intervaly výskytů, blokací a rezervací.
- Úplné a uspořádané pokrytí rozvrhu včetně zdroje a času synchronizace.
- Žádný překryv PENDING/CONFIRMED rezervací ve stejné místnosti, s povoleným dotykem hranic.
- Jedinečná identita místnosti, zdrojové položky, výskytu a přihlášky.

Mezi různými tabulkami hlídají konflikty business služby pod společnými zámky. Publikace akce, vlastnictví a kapacita přihlášek se také kontrolují v transakci, ne jen ve formuláři.

## Jak změnit model

Předem oznámit rozsah změny v Issue, domluvit shared DTO, vytvořit `pnpm db:migrate --name <popis>`, zkontrolovat SQL a přidat smysluplnou migraci k PR. Existující migrace nepřepisovat po nasazení. PostgreSQL constraints nepopsatelné Prismou zachovat jako vlastní SQL. Čerstvou DB i aktualizaci ověřit integračním testem; kolegové použijí `pnpm db:deploy`.
