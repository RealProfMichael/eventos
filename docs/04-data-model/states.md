# Stavy a přechody

Stavy odpovídají enumům v `schema.prisma` a `packages/shared/src/enums.ts`. **Přechody mezi stavy databáze nehlídá** (kromě povolených hodnot `AiAction`); dodržují je business služby v transakci pod zámky ([ADR-002](../adr/002-concurrency-and-consistency.md)). Pravidla přechodů vycházejí z [DOMAIN](../DOMAIN.md).

## Akce (`EventStatus`)

```mermaid
stateDiagram-v2
  [*] --> DRAFT: vytvoření
  DRAFT --> PUBLISHED: publikace
  PUBLISHED --> COMPLETED: po skončení
  PUBLISHED --> CANCELLED: zrušení
  COMPLETED --> [*]
  CANCELLED --> [*]
```

- **DRAFT:** výchozí stav. Vidí ho vlastník a admin, správce prostor jen údaje nutné pro rozhodnutí o rezervaci.
- **Publikace** vyžaduje jednu CONFIRMED rezervaci, aktivní místnost, ověřený rozvrh a bezkonfliktní interval.
- **CANCELLED a COMPLETED jsou konečné** a needitují se jako budoucí akce. Zrušení akce v jedné transakci zavře registrace, zruší aktivní rezervaci a přihlášky a vytvoří audit.
- Zrušení akce ve stavu DRAFT DOMAIN výslovně nepopisuje.
- Viditelnost (`EventVisibility`: PUBLIC, INTERNAL) je samostatná osa, ne stav. INTERNAL se nezařadí do obecného seznamu.
- `registrationOpen` je samostatný přepínač: zavírá se při PENDING rezervaci po přesunu, při blokaci místnosti a při zrušení.

## Rezervace (`ReservationStatus`)

```mermaid
stateDiagram-v2
  [*] --> PENDING: prostor vyžaduje schválení
  [*] --> CONFIRMED: bez konfliktu a bez schvalování
  PENDING --> CONFIRMED: schválení správcem
  PENDING --> REJECTED: zamítnutí
  PENDING --> CANCELLED: stažení organizátorem
  CONFIRMED --> CANCELLED: zrušení
  CONFIRMED --> PENDING: přesun do schvalovaného prostoru
  REJECTED --> [*]
  CANCELLED --> [*]
```

- **PENDING i CONFIRMED blokují místnost** (vylučovací omezení v DB). REJECTED a CANCELLED ji uvolní.
- PENDING **neexpiruje automaticky**; musí ji rozhodnout správce, nebo ji organizátor stáhne.
- Při schválení se znovu kontrolují rozvrh a konflikty.
- Blokace místnosti **nemění stav rezervace**. Upozornění „Vyžaduje změnu“ UI odvodí z konfliktu a nevzniká nový stav.
- Změna času nebo místnosti provede všechny kontroly znovu a ignoruje vlastní měněnou rezervaci. Při selhání zůstává původní rezervace.
- Důvod zamítnutí nemá vlastní sloupec (viz [integrity.md](integrity.md)).

## Přihláška (`RegistrationStatus`)

```mermaid
stateDiagram-v2
  [*] --> REGISTERED: přihlášení, volná kapacita
  [*] --> WAITLISTED: přihlášení, plná kapacita
  WAITLISTED --> REGISTERED: uvolněné místo, první ve frontě
  REGISTERED --> CANCELLED: odhlášení
  WAITLISTED --> CANCELLED: odhlášení
  CANCELLED --> REGISTERED: znovupřihlášení, volná kapacita
  CANCELLED --> WAITLISTED: znovupřihlášení, plná kapacita
  REGISTERED --> ATTENDED: účast
```

- Jedinečnost je `(eventId, userId)`; opakovaná žádost nevytvoří duplicitu.
- Uvolněné místo obsadí první čekající podle `createdAt, id`. Znovupřihlášení zrušeného záznamu **nastaví nový čas vstupu do fronty** (přepíše `createdAt`).
- Existující účastníci se do čekací listiny **nepřesouvají potichu**; při změně do menší místnosti musí nový limit pojmout již REGISTERED.
- Souběžné přihlášky zamykají stejnou akci.
- Stav ATTENDED je v enumu, ale DOMAIN proces jeho nastavení nepopisuje; přechod je zakreslen jen proto, že hodnota existuje.

## AI návrh (`AiAction.status`)

```mermaid
stateDiagram-v2
  [*] --> PROPOSED: nástroj vytvoří návrh
  PROPOSED --> EXECUTED: potvrzení, vše ověřeno
  PROPOSED --> EXPIRED: vypršelo 10 minut
  PROPOSED --> FAILED: konflikt, kapacita nebo role
  PROPOSED --> CANCELLED: zrušeno uživatelem
  EXECUTED --> [*]
  EXPIRED --> [*]
  FAILED --> [*]
  CANCELLED --> [*]
```

- Stav je textový sloupec s `CHECK` omezením na `PROPOSED`, `EXECUTED`, `CANCELLED`, `EXPIRED`, `FAILED`, shodně s `AiActionSchema`.
- Potvrzení znovu ověří vlastníka, stav, platnost, aktuální roli a konflikty. Změna, audit `actorType=AI` a přechod do `EXECUTED` jsou **jedna atomická operace**; dvojí potvrzení změnu neprovede podruhé ([mcp.md](../03-architecture/mcp.md)).

## Synchronizace (`SyncRun.status`)

```mermaid
stateDiagram-v2
  [*] --> running: start běhu
  running --> success: načteno, ověřeno, zapsáno
  running --> failed: chyba načtení nebo validace
  success --> [*]
  failed --> [*]
```

- Hodnoty `running`, `success`, `failed` a druhy `buildings`, `rooms`, `schedules`, `full` jsou jen textové sloupce bez omezení v DB.
- Při selhání se nezveřejní částečná data; pokrytí rozvrhu se potvrzuje až po úspěšném zápisu místnosti ([ADR-005](../adr/005-stag-sync-and-coverage.md)).

## Pokrytí rozvrhu místnosti (odvozený stav)

Pokrytí není uložený stav, ale výsledek porovnání sloupců `Room.schedule*` s hledaným intervalem a aktuálním časem.

| Situace                                                        | Výsledek                                 |
| -------------------------------------------------------------- | ---------------------------------------- |
| všechny `schedule*` sloupce jsou null                          | **bez rozvrhu**, nelze označit za volnou |
| interval leží mimo `scheduleCoveredFrom`–`scheduleCoveredTo`   | **neověřeno** (`UNVERIFIED_SCHEDULE`)    |
| `scheduleSource = LIVE` a `scheduleSyncedAt` starší 24 hodin   | **neověřeno** (zastaralá data)           |
| `scheduleSource = LIVE`, čerstvá data, interval uvnitř pokrytí | **ověřeno**                              |
| `scheduleSource = FIXTURE`, interval uvnitř pokrytí            | **ověřeno v přiznaném offline režimu**   |

Rozhodnutí dělá sdílená logika (`availability-rules.ts`) a odpověď nese `ScheduleCoverage` (`verified`, `coveredFrom`, `coveredTo`, `syncedAt`, `source`). FIXTURE není aktuální stav univerzity a UI to musí přiznat.

## Notifikace (odvozené příznaky)

`Notification` nemá stavový enum. Stav je odvozen ze sloupců:

| `readAt` | `emailSentAt` | Význam                                 |
| -------- | ------------- | -------------------------------------- |
| null     | null          | nepřečtená zpráva, e-mail se neodeslal |
| null     | vyplněno      | nepřečtená, e-mail odeslán             |
| vyplněno | libovolné     | přečtená                               |
