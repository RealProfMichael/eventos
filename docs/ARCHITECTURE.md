# Architektura a MCP

Podrobný návrh je v [architektonické složce](03-architecture/README.md). Modulární monolit udržuje transakce i autorizaci na jednom místě a současně dovoluje týmovou práci po modulech.

```mermaid
flowchart LR
  U[Uživatel] --> W[React SPA]
  W --> R[Nest REST API]
  R --> D[(PostgreSQL)]
  S[UHK STAG] -->|ověřený import| R
  R --> A[AI agent]
  A -->|token uživatele| M[Vlastní MCP HTTP]
  X[Externí MCP klient] --> M
  M -->|stejné REST a práva| R
  R --> N[Notifikace / Mailpit]
```

Agent a HTTP MCP jsou plánované, diagram vyjadřuje cílové propojení. Stdio server a nástroje `list_buildings`, `get_room_detail`, `get_room_schedule` již existují. `get_room_schedule` vrací i coverage. Další nástroje mají samostatné soubory a balíčky, nikoli jeden společný velký soubor.

Čtecí stdio nyní zahrnuje také `search_rooms`, `find_available_rooms` a `check_conflicts`. [A-01 PoC](AI-POC.md) propojuje v terminálu vyměnitelný LLM adapter s těmito nástroji; výpis budov i hledání dostupnosti byly 21. 10. 2026 živě ověřeny vlastním klíčem. Tarif a projektové kvóty ještě musí potvrdit vlastník. Jde o samostatný experiment; nemění cílovou HTTP architekturu a nepřebírá čekající implementaci #70. Rozhodnutí a hranice popisuje [ADR-008](adr/008-llm-read-poc.md). Čísla ADR-002 až ADR-007 používá souběžná dokumentace v #74.

## Jak zkoušet MCP nyní

Spusť plný režim API, vytvoř MCP `.env` pomocí `setup:full`, sestav projekt a spusť `pnpm mcp:inspect`. Inspector obdrží Node proces s `.env` a `dist/server.js`. Lokální stdio používá `EVENTOS_TOKEN` nebo demo e-mail/heslo; toto je vývojový režim jednoho uživatele. `.env` patří na tvůj počítač, ne do gitu.

`pnpm mcp:stdio` je připravený příkaz pro stdio klienta. Pro klienta, který potřebuje absolutní příkaz, nastav Node executable a argumenty `--env-file-if-exists=<absolutní apps/mcp/.env>` a `<absolutní apps/mcp/dist/server.js>`. Aktuální konfiguraci konkrétního externího klienta ověř autor A-22 při implementaci, nepovažuj obecný návod za již otestované připojení.

## HTTP a AI zápisy

A-22 přidá Streamable HTTP transport před A-11. Každý uživatel má samostatného klienta a Bearer token; žádná fallback demo identita. Požadavky A/B musí zůstat oddělené i při souběhu. API ověřuje současnou roli z DB.

A-20 vrací persistované návrhy základních zápisů. A-21 přidá potvrzení se současnou kontrolou práv a konfliktů; A-23 doplní přesuny, historii a notifikace. Backend confirm volá stejné business služby s důvěryhodným ActorContext, žádný zvýšený servisní účet. Opakované potvrzení je idempotentní. [Pravidla AI](DOMAIN.md#ai-potvrzení) jsou závazná i pro externího klienta.
