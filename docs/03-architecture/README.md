# 03 – Architektura (C4 a ADR)

> Pracovní balíček: **WP-D-04**. Dokument popisuje **cílovou** architekturu EventOS. Stručný přehled a návod k MCP je v [ARCHITECTURE](../ARCHITECTURE.md); technologické rozhodnutí v [ADR-001](../adr/001-tech-stack.md). Pravidla, která architektura musí zajistit, jsou v [DOMAIN](../DOMAIN.md).

| Dokument                       | Obsah                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| tento soubor                   | principy, C4 úroveň 1 (kontext), úroveň 2 (kontejnery), mapa repozitáře                    |
| [components.md](components.md) | C4 úroveň 3: moduly API, frontend, MCP, sdílený balíček                                    |
| [runtime.md](runtime.md)       | klíčové běhové scénáře (sekvenční diagramy)                                                |
| [event-bus.md](event-bus.md)   | doménové události, garance doručení a otevřená mezera                                      |
| [mcp.md](mcp.md)               | MCP nástroje, transporty, izolace tokenů, životní cyklus AI návrhu                         |
| ADR v `docs/adr/`              | 001 stack · 002 souběh · 003 události · 004 AI a MCP · 005 STAG · 006 čas · 007 autorizace |

## 1. Architektonické principy

1. **Modulární monolit.** Jeden nasaditelný backend (NestJS) s jasnými hranicemi modulů a interním event busem. Mikroslužby jsme vědomě nezvolili ([ADR-001](../adr/001-tech-stack.md)).
2. **Jedno místo pro pravidla.** Business pravidla, autorizace a transakce žijí v **service** vrstvě API. Controller překládá HTTP, UI a MCP nic nerozhodují.
3. **Ruční UI a AI používají stejné služby.** MCP volá REST API s tokenem uživatele a nemá přímý přístup do DB ani zvýšená práva ([ADR-004](../adr/004-ai-actions-and-mcp.md)).
4. **Pravda je v databázi.** Role se čte z DB při každém požadavku; schovaný prvek UI autorizaci nenahrazuje ([ADR-007](../adr/007-authorization.md)).
5. **Změna + audit v jedné transakci, události až po commitu.** Souběh chrání transakční zámky a exclusion constraint ([ADR-002](../adr/002-concurrency-and-consistency.md), [ADR-003](../adr/003-domain-events-and-notifications.md)).
6. **Neověřená data nejsou volno.** Pokrytí rozvrhu se eviduje pro každou místnost; bez něj se dostupnost nepotvrdí ([ADR-005](../adr/005-stag-sync-and-coverage.md)).
7. **Čas je UTC, zobrazení `Europe/Prague`, interval `[začátek, konec)`** ([ADR-006](../adr/006-time-and-intervals.md)).
8. **Kontrakt nejdřív.** Zod schémata v `packages/shared` jsou společná pro API, mock i MCP; frontend může začít proti mocku.

## 2. C4 – úroveň 1: kontext systému

```mermaid
flowchart LR
  MEM["Člen (student)"]
  ORG["Organizátor"]
  SPR["Správce prostor"]
  ADM["Administrátor"]
  EXT["Externí MCP klient (AI nástroj uživatele)"]

  EVT["EventOS<br/>plánování akcí a rezervací"]

  STAG["UHK STAG API<br/>budovy, místnosti, rozvrhy"]
  LLM["Poskytovatel LLM<br/>výběr v A-01"]
  MAIL["SMTP<br/>lokálně Mailpit"]

  MEM --> EVT
  ORG --> EVT
  SPR --> EVT
  ADM --> EVT
  EXT -->|MCP, token uživatele| EVT
  EVT -->|čtení, synchronizace| STAG
  EVT -->|dotazy agenta| LLM
  EVT -->|oznámení| MAIL
```

- EventOS **nezapisuje do STAG**. Vlastní rezervace nejsou oficiální rezervací univerzity.
- Všechny obrazovky prototypu vyžadují přihlášení (vlastní účty; UHK SSO je jen volitelné rozšíření, [ADR-001](../adr/001-tech-stack.md)).
- Poskytovatel LLM je zatím kandidát (Gemini); výběr a limity zapíše A-01 do vlastního ADR.

## 3. C4 – úroveň 2: kontejnery

```mermaid
flowchart LR
  USER["Uživatel v prohlížeči"]
  CLIENT["Externí MCP klient"]

  subgraph EventOS
    WEB["Web SPA<br/>React + Vite<br/>apps/web"]
    API["REST API<br/>NestJS, modulární monolit<br/>apps/api"]
    AGENT["AI modul<br/>agent + návrhy AiAction<br/>součást API procesu"]
    MCP["MCP server<br/>stdio + Streamable HTTP<br/>apps/mcp"]
    DB[("PostgreSQL 17<br/>Prisma")]
  end

  STAG["UHK STAG API"]
  LLM["Poskytovatel LLM"]
  MAIL["SMTP / Mailpit"]

  USER --> WEB
  WEB -->|"REST /api + SSE"| API
  API --> DB
  API -->|synchronizace| STAG
  API --> MAIL
  API --> AGENT
  AGENT -->|dotazy| LLM
  AGENT -->|"MCP, token uživatele"| MCP
  CLIENT -->|"MCP, Bearer token"| MCP
  MCP -->|"REST, stejná práva"| API
```

| Kontejner         | Technologie                                  | Odpovědnost                                                                                            |
| ----------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| **Web SPA**       | React, Vite, shadcn/ui, React Hook Form, Zod | Obrazovky UC1–UC11, formuláře, kalendář (FullCalendar), chat panel. Nerozhoduje o oprávněních.         |
| **REST API**      | NestJS, Prisma, OpenAPI (`/api/docs`)        | Autentizace, RBAC, doménová pravidla, transakce, audit, události, import ze STAG, SSE stream pro chat. |
| **AI modul**      | uvnitř API procesu, vyměnitelný adapter LLM  | Agent, ukládání a potvrzování `AiAction`, limit kroků a timeouty.                                      |
| **MCP server**    | TypeScript, MCP SDK                          | Nástroje nad REST API; `apps/mcp/src/tools/`. Bez přímého přístupu do DB.                              |
| **PostgreSQL 17** | Prisma migrace                               | Akce, rezervace, přihlášky, audit, notifikace, katalog, rozvrhové výskyty, pokrytí, `AiAction`.        |

Poznámky:

- **Agent volá vlastní MCP přes HTTP** a MCP volá REST. Je to záměrně stejná cesta jako u externího klienta, takže práva a validace nelze obejít zkratkou ([mcp.md](mcp.md)).
- Lokální vývoj: `pnpm dev` (web + mock, bez backendu), `pnpm dev:full` (web + API + DB), MCP samostatně (`pnpm mcp:stdio`, `pnpm mcp:inspect`). Infrastrukturu popisuje [05-infrastructure](../05-infrastructure/README.md).
- Stav: MCP server existuje se stdio i Streamable HTTP transportem (A-22, návod v [ARCHITECTURE](../ARCHITECTURE.md)) a s katalogovými čtecími nástroji `list_buildings`, `search_rooms`, `get_room_detail`, `get_room_schedule`. Backend agent (A-11) a zápisové návrhy (A-20, A-21, A-23) jsou plánované. Diagram popisuje cíl.

## 4. Mapa repozitáře

| Cesta                    | Role v architektuře                                                            |
| ------------------------ | ------------------------------------------------------------------------------ |
| `apps/web/src/features/` | obrazovky SPA po funkcích                                                      |
| `apps/web/src/mocks/`    | smluvené mocky (MSW), ověřené Zod schématy                                     |
| `apps/api/src/modules/`  | doménové moduly (controller → service)                                         |
| `apps/api/src/common/`   | autentizace, politiky (RBAC), transakční zámky, chyby                          |
| `apps/api/prisma/`       | model, migrace, seed                                                           |
| `apps/mcp/src/tools/`    | MCP nástroje, každý v samostatném souboru                                      |
| `packages/shared/src/`   | Zod kontrakty, typy, časové funkce, `availability-rules.ts`, doménové události |
| `fixtures/stag/`         | uložené odpovědi STAG pro reprodukovatelné testy                               |
