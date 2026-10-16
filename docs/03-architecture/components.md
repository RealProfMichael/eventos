# C4 – úroveň 3: komponenty

Návazně na [kontejnery](README.md#3-c4--úroveň-2-kontejnery). Moduly odpovídají složkám v `apps/api/src/modules/`.

## 1. REST API – moduly

```mermaid
flowchart TB
  subgraph common["common (průřezové)"]
    AUTHC["auth: guards, RBAC politiky"]
    TXL["transakce a zámky"]
    ERR["chyby a mapování na HTTP"]
  end

  AUTH["auth"]
  USERS["users"]
  CAT["catalog<br/>budovy, místnosti, obsazenost"]
  AVL["availability<br/>hledání a kontrola konfliktů"]
  EVN["events"]
  RES["reservations<br/>včetně schvalování a blokací"]
  REG["registrations"]
  AUD["audit"]
  NOT["notifications"]
  STAGM["stag-sync"]
  AI["ai<br/>agent, AiAction"]

  EVN --> RES
  REG --> EVN
  RES --> AVL
  AVL --> CAT
  STAGM --> CAT
  EVN --> AUD
  RES --> AUD
  REG --> AUD
  AI --> AUD
  AI --> EVN
  AI --> RES
  AI --> REG
  RES -. "událost po commitu" .-> NOT
  EVN -. "událost po commitu" .-> NOT
  REG -. "událost po commitu" .-> NOT
  STAGM -. "stag.sync.finished" .-> NOT
```

| Modul           | Odpovědnost                                                                                                                              | Balíčky                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `auth`          | přihlášení, registrace (MEMBER), změna hesla                                                                                             | B-01                         |
| `users`         | správa uživatelů a rolí (admin)                                                                                                          | B-25                         |
| `catalog`       | budovy, místnosti, filtry, detail, **obsazenost** (`occupancy-reader`): rozvrh STAG + PENDING/CONFIRMED rezervace + blokace + `coverage` | B-03, B-04                   |
| `availability`  | `POST /availability/search`, `POST /availability/check`; pravidla ve sdíleném `availability-rules.ts`                                    | B-10, B-11                   |
| `events`        | akce, stavy (DRAFT, PUBLISHED, CANCELLED, COMPLETED), publikace, zrušení, `/me/dashboard`, kalendářový feed                              | B-12, B-15                   |
| `reservations`  | vytvoření, zrušení, změna, alternativy, schvalování, blokace místností                                                                   | B-13, B-20, B-21, B-22       |
| `registrations` | přihlášky, kapacita, FIFO čekací listina                                                                                                 | B-14                         |
| `audit`         | `AuditService.record(tx, actor, změna)`, `GET /audit`                                                                                    | B-24                         |
| `notifications` | in-app zprávy, e-mail, read/read-all, `/events/:id/notify`                                                                               | B-23                         |
| `stag-sync`     | `StagClient`, import budov/místností/rozvrhů, `SyncRun`, cron                                                                            | I-01 až I-04                 |
| `ai`            | agent, MCP klient, SSE, persistované `AiAction`, potvrzení                                                                               | A-01, A-11, A-20, A-21, A-23 |

Směr závislostí: controller → service → Prisma. Moduly nesahají do cizích tabulek mimo své služby; sdílené čtení obsazenosti je výslovná výjimka (`catalog/occupancy-reader`). Zápisové služby (`events`, `reservations`, `registrations`) volají `availability` a `audit` **uvnitř téže transakce**.

### Průřezové komponenty (`common/`)

- **auth:** ověření tokenu, načtení aktuální role z DB při každém požadavku, RBAC politiky (vlastník vs. správce vs. admin) ([ADR-007](../adr/007-authorization.md)).
- **transakce a zámky:** pomocné funkce pro zámky na úrovni transakce (`event:<id>`, `room:<id>`) ([ADR-002](../adr/002-concurrency-and-consistency.md)).
- **chyby:** mapování doménových chyb na HTTP (409 při závodu, `UNVERIFIED_SCHEDULE`, 403/404 bez úniku údajů).

## 2. Sdílený balíček `packages/shared`

Jediný zdroj kontraktů pro API, mock i MCP:

- Zod schémata požadavků/odpovědí a odvozené typy (včetně `AiAction`, `AiOperationSchema`, `AiStreamEventSchema`),
- časové funkce (Praha ↔ UTC, DST),
- `availability-rules.ts` (sdílená pravidla konfliktů a skóre),
- typované doménové události ([event-bus.md](event-bus.md)).

## 3. Web SPA

| Oblast                | Umístění                                                                                                                                      |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| UI komponenty, layout | `apps/web/src/components/ui` (shadcn/ui)                                                                                                      |
| funkce podle UC       | `features/` – `catalog`, `search`, `events`, `calendar`, `dashboard`, `approvals`, `notifications`, `audit`, `admin`, `ai-chat`               |
| směrování a role      | `apps/web/src/app` (chráněné routy, menu podle role, 403/404, odhlášení při 401 a vyčištění cache)                                            |
| mocky                 | `apps/web/src/mocks/` – nový balíček si zakládá vlastní soubor a ověřuje odpověď Zod schématem; neimplementované mock endpointy vracejí `501` |

UI **pomáhá navigovat**, nerozhoduje o oprávněních. Při změně role nebo odhlášení se zahodí cache předchozího uživatele.

## 4. MCP server

Nástroje v `apps/mcp/src/tools/` (po souborech) volají REST API; podrobnosti v [mcp.md](mcp.md).
