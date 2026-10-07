# 04 – Datový model (Technický design)

> Pracovní balíček: **WP-D-05**. Zdroj pravdy: [`apps/api/prisma/schema.prisma`](../../apps/api/prisma/schema.prisma).

```mermaid
erDiagram
    User ||--o{ Event : organizuje
    User ||--o{ Registration : "přihlašuje se"
    User ||--o{ Notification : dostává
    User ||--o{ AuditLog : provedl
    Building ||--o{ Room : obsahuje
    Room ||--o{ ScheduleSlot : "STAG rozvrh"
    ScheduleSlot ||--o{ ScheduleOccurrence : "konkrétní výskyty"
    Room ||--o{ Reservation : "je rezervována"
    Room ||--o{ RoomBlock : "výpadek / blokace"
    Event ||--o{ Reservation : má
    Event ||--o{ Registration : má
```

## Klíčové entity

| Entita | Popis |
|---|---|
| `Building`, `Room` | Katalog ze STAG (`source = STAG`), lze přidat i vlastní (`LOCAL`). `requiresApproval` = velké sály. |
| `ScheduleSlot` | Opakující se rozvrhová akce ze STAG (den, čas, sudý/lichý týden, období). |
| `ScheduleOccurrence` | Materializovaný konkrétní výskyt → kontrola konfliktů jedním dotazem na překryv intervalů. |
| `RoomBlock` | Ruční blokace (porucha, údržba). |
| `Event` | Akce: `DRAFT → PUBLISHED → CANCELLED / COMPLETED`. |
| `Reservation` | Místnost + čas pro akci: `PENDING → CONFIRMED / REJECTED`, `CANCELLED`. |
| `Registration` | Přihláška: `REGISTERED`, `WAITLISTED`, `CANCELLED`, `ATTENDED`. |
| `AuditLog` | Historie změn, `actorType` = `USER` / `AI` / `SYSTEM`. |
| `Notification` | In-app notifikace, případně odeslaný e-mail. |
| `SyncRun` | Log běhů STAG synchronizace. |

<!-- TODO(WP-D-05): stavové diagramy Event a Reservation, popis atributů -->
