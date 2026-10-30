# Běhové scénáře

Čtyři scénáře, na kterých je vidět, jak spolu moduly, transakce a události fungují. Pravidla vycházejí z [DOMAIN](../DOMAIN.md). Pořadí kroků je cílové; implementace postupuje po balíčcích.

## 1. Vytvoření rezervace (B-13)

```mermaid
sequenceDiagram
  autonumber
  participant UI as Web SPA
  participant C as ReservationsController
  participant S as ReservationsService
  participant V as AvailabilityService
  participant DB as PostgreSQL
  participant A as AuditService
  participant B as Event bus

  UI->>C: POST rezervace (eventId, roomId, interval)
  C->>S: create(actor z tokenu, vstup)
  S->>DB: BEGIN
  S->>DB: zámky event a room
  S->>V: check(tx, interval)
  V-->>S: bez konfliktu, pokrytí ověřeno
  S->>DB: INSERT rezervace (CONFIRMED nebo PENDING)
  Note over DB: exclusion constraint chrání před souběhem
  S->>A: record(tx, actor USER, nové hodnoty)
  S->>DB: COMMIT
  S->>B: emit událost (po commitu)
  S-->>UI: 201
```

- Konflikt (`SCHEDULE`, `RESERVATION`, `BLOCK`, `CAPACITY`, `INACTIVE_ROOM`) nebo neověřené pokrytí (`UNVERIFIED_SCHEDULE`) vrací srozumitelnou chybu; při souběhu, který zachytí constraint, je odpověď **409**.
- `requiresApproval=true` vede na PENDING, jinak na CONFIRMED. PENDING i CONFIRMED blokují místnost.
- Při chybě se transakce vrací, takže **nevznikne žádný audit ani událost**.
- Pokud změna vyvolává notifikaci, záznam o ní se zapíše **ve stejné transakci** a doručí se po commitu ([ADR-003](../adr/003-domain-events-and-notifications.md)).

## 2. Potvrzení AI návrhu (A-20, A-21)

```mermaid
sequenceDiagram
  autonumber
  participant UI as Chat panel
  participant AI as AI modul
  participant M as MCP server
  participant API as REST API
  participant DB as PostgreSQL

  UI->>AI: zpráva uživatele
  AI->>M: nástroj find_available_rooms
  M->>API: POST /availability/search (token uživatele)
  API-->>M: výsledky a coverage
  AI->>M: nástroj create_reservation
  M->>API: POST /ai/actions (návrh)
  API->>DB: uloží AiAction PROPOSED, platnost 10 min
  API-->>UI: karta návrhu (místnost, čas Praha, upozornění)
  UI->>API: Potvrdit
  API->>DB: BEGIN, načte aktuální roli, stav, platnost
  API->>API: znovu ověří konflikty a kapacitu
  API->>DB: provede změnu, audit actorType=AI, AiAction EXECUTED
  API->>DB: COMMIT
  API-->>UI: výsledek
```

- Návrh nic nerezervuje. Potvrzení běží přes **stejné business služby** s důvěryhodným `ActorContext`, žádný servisní účet se zvýšenými právy.
- Dvojí potvrzení je idempotentní: druhý pokus nic neprovede. Zastaralý návrh končí `EXPIRED`, konflikt `FAILED`.

## 3. Synchronizace STAG (I-03, I-04)

```mermaid
sequenceDiagram
  autonumber
  participant T as Cron nebo admin
  participant SS as StagSyncService
  participant ST as STAG API
  participant DB as PostgreSQL
  participant B as Event bus

  T->>SS: spustit synchronizaci
  SS->>ST: načíst celý podklad (před transakcí)
  SS->>SS: validace, neznámé opakování je chyba
  loop každá místnost
    SS->>DB: BEGIN, zámek room
    SS->>DB: nahradit výskyty, smazat zmizelé
    SS->>DB: potvrdit pokrytí (coveredFrom/To, syncedAt, source)
    SS->>DB: COMMIT
  end
  SS->>DB: uložit SyncRun
  SS->>B: stag.sync.finished
```

- HTTP volání probíhají **před** transakcí. Při chybě načtení nebo validace se nezveřejní žádná částečná data.
- Synchronizace **nemaže lokální rezervace** EventOS.

## 4. Blokace místnosti (B-22)

```mermaid
sequenceDiagram
  autonumber
  participant SM as Správce prostor
  participant API as ReservationsService
  participant DB as PostgreSQL
  participant B as Event bus
  participant N as Notifications

  SM->>API: POST /room-blocks (místnost, interval, důvod)
  API->>DB: BEGIN, zámek room
  API->>DB: uložit blokaci, najít kolidující rezervace
  API->>DB: zavřít přihlašování zasažených akcí, audit
  API->>DB: COMMIT
  API->>B: room.blocked (seznam zasažených)
  B->>N: upozornění organizátorům s nabídkou alternativ
```

- Blokace je skutečný výpadek a **smí překrýt** existující rezervaci. Zasažené rezervace zůstanou dohledatelné.
- Odstranění blokace nic **neobnoví**; organizátor stav ověří a obnoví sám.
- Upozornění organizátorům jsou **automatická** (perzistentní záznam v transakci, doručení po commitu).
