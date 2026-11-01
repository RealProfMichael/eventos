# Integrita, indexy a mezery modelu

## 1. Omezení v databázi

Prisma neumí vyjádřit všechna omezení PostgreSQL. Proto je v druhé migraci ručně psané SQL (vyžaduje rozšíření `btree_gist`), které se nesmí ztratit při změnách modelu.

| Omezení                         | Tabulka              | Co zajišťuje                                                                                                                            |
| ------------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `Room_capacity_nonnegative`     | `Room`               | `capacity >= 0`                                                                                                                         |
| `Room_schedule_coverage_valid`  | `Room`               | pokrytí je buď celé prázdné, nebo celé vyplněné; `scheduleSource` je `LIVE` nebo `FIXTURE`; `coveredFrom < coveredTo`                   |
| `ScheduleOccurrence_time_order` | `ScheduleOccurrence` | `startsAt < endsAt`                                                                                                                     |
| `RoomBlock_time_order`          | `RoomBlock`          | `startsAt < endsAt`                                                                                                                     |
| `Reservation_time_order`        | `Reservation`        | `startsAt < endsAt`                                                                                                                     |
| `Event_capacity_positive`       | `Event`              | `expectedAttendees > 0`, `capacityLimit` je null nebo `> 0`                                                                             |
| `Reservation_no_active_overlap` | `Reservation`        | **vylučovací omezení**: ve stejné místnosti se nesmí překrývat intervaly `[startsAt, endsAt)` rezervací ve stavu PENDING nebo CONFIRMED |
| `AiAction_status_valid`         | `AiAction`           | `status` je `PROPOSED`, `EXECUTED`, `CANCELLED`, `EXPIRED` nebo `FAILED`                                                                |

- Vylučovací omezení používá `tsrange(startsAt, endsAt, '[)')`, takže **dotyk hranic je povolen** (rezervace končící ve 14:00 nekoliduje s rezervací začínající ve 14:00). REJECTED a CANCELLED místnost neblokují.
- Porušení omezení se mapuje na srozumitelnou chybu **409** ([ADR-002](../adr/002-concurrency-and-consistency.md)). Omezení je poslední pojistka; běžný konflikt zachytí kontrola dostupnosti pod zámky.

## 2. Unikáty

| Unikát                                 | Význam                                                 |
| -------------------------------------- | ------------------------------------------------------ |
| `User(email)`                          | jedinečný přihlašovací e-mail                          |
| `Building(code)`                       | jedinečný kód budovy                                   |
| `Room(buildingId, code)`               | identita místnosti; `stagId` záměrně **není** unikátní |
| `ScheduleSlot(sourceKey)`              | identita zdrojové položky STAG                         |
| `ScheduleOccurrence(slotId, startsAt)` | import nevytvoří duplicitní výskyt                     |
| `Registration(eventId, userId)`        | jedna přihláška na uživatele a akci                    |

## 3. Indexy

| Index                                          | Účel                             |
| ---------------------------------------------- | -------------------------------- |
| `Room(capacity)`                               | hledání podle kapacity           |
| `ScheduleOccurrence(roomId, startsAt, endsAt)` | kontrola konfliktů s rozvrhem    |
| `RoomBlock(roomId, startsAt, endsAt)`          | kontrola blokací                 |
| `Reservation(roomId, startsAt, endsAt)`        | kontrola konfliktů s rezervacemi |
| `Reservation(status)`, `Event(status)`         | fronty a seznamy podle stavu     |
| `Notification(userId, readAt)`                 | seznam a počet nepřečtených      |
| `AuditLog(entityType, entityId)`               | historie konkrétní entity        |
| `AuditLog(createdAt)`                          | časové filtrování auditu         |
| `AiAction(userId, status)`                     | návrhy uživatele podle stavu     |

## 4. Co databáze nehlídá

Tohle drží business služby v transakci pod zámky (`event:<id>`, `room:<id>`), ne databáze:

- přechody stavů akce, rezervace a přihlášky,
- **nejvýše jedna aktivní rezervace na akci**,
- publikační podmínky (potvrzená rezervace, aktivní místnost, ověřený rozvrh),
- `expectedAttendees` a `capacityLimit` nepřevyšují kapacitu rezervované místnosti,
- kapacita přihlášek a posun z čekací listiny,
- vlastnictví a role (viz [ADR-007](../adr/007-authorization.md)),
- konflikty mezi různými tabulkami (rezervace proti rozvrhu a blokacím; blokace smí překrýt rezervaci záměrně).

## 5. Mezery mezi modelem a pravidly

Pozorování z revize schématu proti [DOMAIN](../DOMAIN.md) a ADR. Nejde o požadavek je zde opravovat; jsou to vstupy pro příslušné balíčky.

| #   | Zjištění                                                                                                                                                                                                                                                                | Kde řešit                   |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| 1   | **`Notification` nemá stav doručení, počet pokusů ani klíč pro idempotenci**, jen `emailSentAt`. [ADR-003](../adr/003-domain-events-and-notifications.md) vyžaduje perzistentní záznam v transakci s opakováním a idempotentním doručením. K tomu bude potřeba migrace. | B-23                        |
| 2   | **Jedna aktivní rezervace na akci není omezení v DB.** Hlídá ji jen služba. Případně by ji šlo zajistit částečným unikátním indexem na `eventId` pro stavy PENDING a CONFIRMED.                                                                                         | B-13, případně nová migrace |
| 3   | **Důvod zamítnutí nemá vlastní sloupec.** `DecideReservationSchema` má `reason`, ale `Reservation` má jen `note` (poznámku k žádosti). Důvod se musí ukládat do `note` nebo do `AuditLog.changes`.                                                                      | B-20                        |
| 4   | **Čas vstupu do fronty je `Registration.createdAt`.** Znovupřihlášení ho přepisuje, původní čas zůstává jen v auditu. Samostatný sloupec model nemá.                                                                                                                    | B-14                        |
| 5   | **Stav ATTENDED** je v enumu, ale DOMAIN ani UC proces jeho nastavení nepopisují.                                                                                                                                                                                       | po upřesnění zadání         |
| 6   | **`Reservation → Event` je `CASCADE`.** Smazáním akce zmizí i historie rezervací. Akce se proto mají rušit stavem `CANCELLED`, nikoli mazat; API by hard delete nemělo nabízet.                                                                                         | B-12                        |
| 7   | **`SyncRun.kind` a `status` jsou volné texty** bez `CHECK`, na rozdíl od `AiAction.status`.                                                                                                                                                                             | I-04                        |
| 8   | **Dva kódy místností sdílejí `stagId`.** Import musí aliasy vyřešit, nebo zachovat jako neověřené pro rezervaci.                                                                                                                                                        | I-02                        |
| 9   | **Čas akce není v `Event`.** Kalendář a seznamy musí čas brát z aktivní rezervace; akce bez aktivní rezervace nemá čas.                                                                                                                                                 | B-12, B-15                  |
| 10  | **`AuditLog` odkazuje na entitu polymorfně**, bez cizího klíče. Konzistenci `entityType`/`entityId` musí hlídat `AuditService`.                                                                                                                                         | B-24                        |
