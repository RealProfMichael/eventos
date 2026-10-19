# MCP a AI

Vlastní MCP server je jednou ze dvou cest, kterými se AI dostává k datům; druhou je ruční UI. **Obě používají stejné REST API, stejná oprávnění a stejné business služby.** Rozhodnutí zachycuje [ADR-004](../adr/004-ai-actions-and-mcp.md); uživatelská stránka je v [UC7](../02-use-cases/uc07-ai-asistent.md).

## Transporty

| Transport       | Použití                                                                    | Stav             |
| --------------- | -------------------------------------------------------------------------- | ---------------- |
| stdio           | vývoj a Inspector, jeden uživatel (`EVENTOS_TOKEN` nebo demo e-mail/heslo) | existuje         |
| Streamable HTTP | backend agent a externí klienti, Bearer token                              | A-22 (před A-11) |

HTTP režim: **ověřený Bearer token, samostatná instance MCP pro každého klienta, žádný sdílený token ani fallback na demo identitu.** Požadavky uživatelů A a B musí zůstat oddělené i při souběhu.

## Nástroje

| Typ                   | Nástroje                                                                                      | Balíček  |
| --------------------- | --------------------------------------------------------------------------------------------- | -------- |
| čtení (bez potvrzení) | `list_buildings`, `get_room_detail`, `get_room_schedule` (včetně coverage)                    | existují |
| čtení                 | `find_available_rooms`, `check_conflicts`, `list_events`, `get_event`, `list_my_reservations` | A-10     |
| čtení                 | `get_history`, `find_alternatives`                                                            | A-23     |
| návrh zápisu          | `create_event`, `create_reservation`, `cancel_reservation`, `register_for_event`              | A-20     |
| návrh zápisu          | `change_reservation`, `notify_attendees`                                                      | A-23     |

- Každý nástroj má samostatný soubor v `apps/mcp/src/tools/`; schémata a výstupy pocházejí z `packages/shared`.
- **Žádný nástroj nezapisuje přímo.** Zápisové nástroje vracejí persistovaný návrh `AiAction` (`POST /ai/actions`).
- Chyby API se vracejí srozumitelně (včetně `UNVERIFIED_SCHEDULE`), asistent je nezamlčí.

## Životní cyklus AI návrhu

```mermaid
stateDiagram-v2
  [*] --> PROPOSED: nástroj vytvoří návrh (platnost 10 min)
  PROPOSED --> EXECUTED: Potvrdit, vše ověřeno
  PROPOSED --> EXPIRED: vypršela platnost
  PROPOSED --> FAILED: konflikt, kapacita nebo role
  PROPOSED --> CANCELLED: Zrušit uživatelem
  EXECUTED --> [*]
  EXPIRED --> [*]
  FAILED --> [*]
  CANCELLED --> [*]
```

Stavy odpovídají enumu v `packages/shared/src/schemas/ai.ts`.

Při potvrzení server **znovu** načte vlastníka návrhu, stav, platnost, aktuální roli a konflikty. Provedení změny, audit s `actorType=AI` a přechod do `EXECUTED` jsou **jedna atomická operace**. Dvojí potvrzení změnu neprovede podruhé.

## Bezpečnostní hranice

- Návrh patří **jednomu uživateli** a nikdo jiný ho nepotvrdí.
- Nástroje **zachovávají viditelnost REST API**. AI nesmí získat víc než ruční UI: např. správce prostor nevidí přes `get_event` cizí DRAFT, jen omezená data pro rozhodnutí o rezervaci ([UC6](../02-use-cases/uc06-schvalovani-rezervaci.md)).
- `actorType=AI` nastavuje **jen server** při potvrzeném `AiAction`. Běžný REST/MCP klient ho nemůže zadat hlavičkou (např. `X-Actor-Type` se ignoruje).
- Žádný tool nesmí potvrzení obejít přímým zápisem do DB ani jiným REST voláním pod zvýšenými právy.
- Externí MCP klient má stejné čtecí nástroje a návrhy; potvrzuje se v EventOS pro téhož uživatele.
- Klíč LLM providera je **pouze v backend `.env`**, nikdy v prohlížeči ani MCP klientovi. Provider je za vyměnitelným adaptérem.
- Backend agent má pro každý požadavek vlastní klient/token, timeout a **limit kroků nástrojů**.

## Streamování

Odpověď agenta se do chat panelu přenáší pomocí SSE podle `AiStreamEventSchema`. Panel zobrazuje i volané nástroje a jejich výsledky.
