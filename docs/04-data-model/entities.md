# Entity a vazby

ERD po doménách s atributy podle `schema.prisma`. Klíče: `PK` primární, `FK` cizí, `UK` unikátní. Čas je v DB `TIMESTAMP(3)` ukládaný jako UTC; zobrazení v `Europe/Prague` dělá UI ([ADR-006](../adr/006-time-and-intervals.md)). Identifikátory jsou `cuid()` řetězce.

## 1. Uživatelé

```mermaid
erDiagram
  User {
    String id PK
    String email UK
    String name
    String passwordHash
    Role role "výchozí MEMBER"
    DateTime createdAt
    DateTime updatedAt
  }
```

- Jediná role na uživatele (`ADMIN`, `SPACE_MANAGER`, `ORGANIZER`, `MEMBER`). Role se čte z DB při každém požadavku ([ADR-007](../adr/007-authorization.md)).
- Model nemá příznak deaktivace ani tabulku relací/tokenů. Uživatele nelze smazat, pokud na něj odkazuje akce, rezervace nebo blokace (`RESTRICT`).

## 2. Katalog a rozvrh (STAG)

```mermaid
erDiagram
  Building ||--o{ Room : "obsahuje"
  Room ||--o{ ScheduleSlot : "zdroj"
  ScheduleSlot ||--o{ ScheduleOccurrence : "výskyt"
  Room ||--o{ ScheduleOccurrence : "obsazeno"
  Room ||--o{ RoomBlock : "výpadek"
  User ||--o{ RoomBlock : "vytvořil"

  Building {
    String id PK
    String code UK "STAG zkrBudovy"
    String name
    String address
    Float lat
    Float lng
    DataSource source "STAG nebo LOCAL"
  }
  Room {
    String id PK
    String buildingId FK
    String code "unikátní v budově"
    String stagId "není unikátní"
    String type
    Int capacity
    String floor
    String department
    String note
    String features "TEXT pole"
    Boolean requiresApproval
    Boolean isActive
    DataSource source
    DateTime lastSyncedAt
    DateTime scheduleSyncedAt
    DateTime scheduleCoveredFrom
    DateTime scheduleCoveredTo
    String scheduleSource "LIVE nebo FIXTURE"
  }
  ScheduleSlot {
    String id PK
    String sourceKey UK
    Int stagId "roakIdno, může být null"
    Int referencedId
    String sourceKind "R J Z G"
    String roomId FK
    String title
    String subjectCode
    String kind
    String teacher
    Int dayOfWeek "1 až 7"
    String startTime "HH:mm Praha"
    String endTime
    WeekParity parity
    DateTime dateFrom
    DateTime dateTo
    String semester "může být null"
    String year
    Json raw
    DateTime syncedAt
  }
  ScheduleOccurrence {
    String id PK
    String slotId FK
    String roomId FK
    DateTime startsAt
    DateTime endsAt
  }
  RoomBlock {
    String id PK
    String roomId FK
    DateTime startsAt
    DateTime endsAt
    String reason
    String createdById FK
    DateTime createdAt
  }
```

- **Building:** `code` je unikátní (STAG `zkrBudovy`, např. `J`). `source` rozlišuje data ze STAG a lokální.
- **Room:** identita je `(buildingId, code)`. `stagId` **není unikátní** ani v rámci budovy. `scheduleCovered*`, `scheduleSyncedAt` a `scheduleSource` jsou **buď všechna null, nebo všechna vyplněná** (pokrytí rozvrhu, viz [integrity.md](integrity.md)). Prázdné pokrytí znamená, že místnost nelze označit jako volnou ([ADR-005](../adr/005-stag-sync-and-coverage.md)). `features` je pole textů, `requiresApproval` vede na PENDING.
- **ScheduleSlot:** zdrojová položka STAG s identitou `sourceKey`. `stagId` (`roakIdno`) a `semester` mohou být null. `sourceKind` je druh akce R/J/Z/G, `raw` uchovává zdrojové pravidlo pro diagnostiku. `startTime`/`endTime` jsou místní časy `Europe/Prague`.
- **ScheduleOccurrence:** materializovaný konkrétní UTC interval, díky kterému je kontrola konfliktů jeden dotaz. `(slotId, startsAt)` je unikátní.
- **RoomBlock:** ruční blokace místnosti. Smí překrýt existující rezervaci (skutečný výpadek), proto na ni neplatí vylučovací omezení rezervací.

## 3. Akce, rezervace, přihlášky

```mermaid
erDiagram
  User ||--o{ Event : "organizuje"
  Event ||--o{ Reservation : "má"
  Room ||--o{ Reservation : "rezervace"
  User ||--o{ Reservation : "žádá"
  User |o--o{ Reservation : "rozhoduje"
  Event ||--o{ Registration : "přihlášky"
  User ||--o{ Registration : "účast"

  Event {
    String id PK
    String title
    String description
    String organizerId FK
    EventStatus status "výchozí DRAFT"
    EventVisibility visibility "výchozí PUBLIC"
    Int expectedAttendees "kladné"
    Int capacityLimit "kladné nebo null"
    Boolean registrationOpen "výchozí false"
    DateTime createdAt
    DateTime updatedAt
  }
  Reservation {
    String id PK
    String eventId FK
    String roomId FK
    DateTime startsAt
    DateTime endsAt
    ReservationStatus status "výchozí PENDING"
    String requestedById FK
    String decidedById FK
    DateTime decidedAt
    String note
    DateTime createdAt
    DateTime updatedAt
  }
  Registration {
    String id PK
    String eventId FK
    String userId FK
    RegistrationStatus status "výchozí REGISTERED"
    DateTime createdAt "čas vstupu do fronty"
  }
```

- **Event:** obsah a stav akce. **Nemá vlastní čas ani místnost**; ty nese aktivní rezervace. `registrationOpen` je explicitní přepínač přihlašování (zavírá se např. při PENDING nebo výpadku). `capacityLimit` je volitelný; pokud chybí, platí `expectedAttendees`.
- **Reservation:** interval `[startsAt, endsAt)` v jedné místnosti. `requestedById` je žadatel, `decidedById`/`decidedAt` vyplňuje rozhodnutí správce. V základním workflow má akce nejvýše jednu aktivní rezervaci (PENDING nebo CONFIRMED); ostatní (REJECTED, CANCELLED) jsou historie. `note` je poznámka k žádosti.
- **Registration:** jedna přihláška na dvojici `(eventId, userId)`. `createdAt` slouží zároveň jako **čas vstupu do fronty**; FIFO pořadí je `createdAt, id`. Při opětovném přihlášení se záznam znovu aktivuje a čas se nastaví znovu.
- **EventGroup a EventGroupMember:** skupinu vytvoří admin. Vazba na uživatele má složený klíč `(groupId, userId)`. Akce může odkazovat na jednu skupinu, pokud používá viditelnost INTERNAL.

## 4. Systémové záznamy

```mermaid
erDiagram
  User ||--o{ Notification : "má doručení"
  NotificationMessage ||--o{ Notification : "má příjemce"
  User |o--o{ AuditLog : "aktér"
  User ||--o{ AiAction : "návrhy"

  NotificationMessage {
    String id PK
    String type
    String title
    String body
    String link
  }
  Notification {
    String id PK
    String userId FK
    String messageId FK
    String dedupeKey
    DateTime readAt "null = nepřečteno"
    DateTime emailSentAt "null = e-mail neodeslán"
    Int emailAttempts
    DateTime nextEmailAttemptAt
    DateTime emailClaimUntil
    DateTime createdAt
  }
  AuditLog {
    String id PK
    String actorId FK "null u SYSTEM"
    ActorType actorType "USER AI SYSTEM"
    String entityType "polymorfní odkaz"
    String entityId "polymorfní odkaz"
    String action
    Json changes
    DateTime createdAt
  }
  AiAction {
    String id PK
    String userId FK
    String status "PROPOSED výchozí"
    Json operation "AiOperationSchema"
    Json result
    DateTime expiresAt
    DateTime createdAt
    DateTime updatedAt
  }
  SyncRun {
    String id PK
    String kind "buildings rooms schedules full"
    String status "running success failed"
    DateTime startedAt
    DateTime finishedAt
    Json stats
    String error
  }
```

- **NotificationMessage / Notification:** společný obsah a samostatný stav doručení pro každého uživatele. `(userId, dedupeKey)` chrání před opakováním. `NotificationRequest` drží u výslovné zprávy kontrolní otisk textu pro ověření opakované žádosti.
- **AuditLog:** aktér a změna zapsané ve **stejné transakci** jako změna ([ADR-002](../adr/002-concurrency-and-consistency.md)). `actorType` je USER, AI nebo SYSTEM (nastavuje server). `actorId` je null pro SYSTEM nebo smazaného uživatele. `changes` nese původní a nové hodnoty. Odkaz na entitu je polymorfní, bez cizího klíče.
- **AiAction:** persistovaný návrh AI. `operation` je JSON validovaný schématem `AiOperationSchema` (druhy `CREATE_EVENT`, `CREATE_RESERVATION`, `CHANGE_RESERVATION`, `CANCEL_RESERVATION`, `REGISTER_FOR_EVENT`, `NOTIFY_ATTENDEES`). Platnost 10 minut je v `expiresAt`. Stav je textový sloupec s `CHECK` omezením na povolené hodnoty.
- **SyncRun:** diagnostika běhů importu (`kind`, `status`, `stats`, `error`). Nemá cizí klíč na místnosti; pokrytí je na `Room`.

## 5. Vazby a mazání (`onDelete`)

| Vazba                                | Chování při smazání rodiče | Poznámka                                                      |
| ------------------------------------ | -------------------------- | ------------------------------------------------------------- |
| `Room → Building`                    | `RESTRICT`                 | budovu s místnostmi nelze smazat                              |
| `ScheduleSlot → Room`                | `CASCADE`                  | smazání místnosti odstraní zdrojové položky                   |
| `ScheduleOccurrence → ScheduleSlot`  | `CASCADE`                  | výskyty zmizí se zdrojovou položkou (import je nahrazuje)     |
| `ScheduleOccurrence → Room`          | `CASCADE`                  |                                                               |
| `RoomBlock → Room`                   | `CASCADE`                  |                                                               |
| `RoomBlock → User` (autor)           | `RESTRICT`                 | autora blokace nelze smazat                                   |
| `Event → User` (organizátor)         | `RESTRICT`                 | organizátora s akcemi nelze smazat                            |
| `Reservation → Event`                | `CASCADE`                  | rezervace zmizí s akcí; akce se proto **ruší stavem**, nemaže |
| `Reservation → Room`                 | `RESTRICT`                 | místnost s rezervacemi nelze smazat                           |
| `Reservation → User` (žadatel)       | `RESTRICT`                 |                                                               |
| `Reservation → User` (rozhodl)       | `SET NULL`                 | po smazání rozhodujícího zůstane rezervace bez rozhodujícího  |
| `Registration → Event` / `→ User`    | `CASCADE`                  |                                                               |
| `Notification → User`                | `CASCADE`                  |                                                               |
| `Notification → NotificationMessage` | `RESTRICT`                 | společný obsah zůstává, dokud má příjemce                     |
| `Event → EventGroup`                 | `RESTRICT`                 | skupinu používanou akcí nelze smazat                          |
| `EventGroupMember → EventGroup/User` | `CASCADE`                  | členství nemá bez uživatele nebo skupiny význam               |
| `AuditLog → User` (aktér)            | `SET NULL`                 | audit zůstává i po smazání uživatele                          |
| `AiAction → User`                    | `CASCADE`                  |                                                               |

Synchronizace STAG **nemaže lokální rezervace**: rezervace jsou na `Room` vázané přes `RESTRICT` a import nahrazuje jen `ScheduleSlot` a `ScheduleOccurrence` ([ADR-005](../adr/005-stag-sync-and-coverage.md)).
