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

Čtecí backendový agent nyní používá vlastní HTTP MCP a posílá SSE události; stav, konfigurace a omezení jsou v [návodu AI agenta](AI-AGENT.md). Webový chat a potvrzované zápisy jsou stále plánované. MCP má šest čtecích nástrojů včetně dostupnosti a konfliktů; obsazenost vrací coverage. Další nástroje mají samostatné soubory a balíčky, nikoli jeden společný velký soubor.

Čtecí stdio nyní zahrnuje také `search_rooms`, `find_available_rooms` a `check_conflicts`. [A-01 PoC](AI-POC.md) propojuje v terminálu vyměnitelný LLM adapter s těmito nástroji; výpis budov i hledání dostupnosti byly 21. 10. 2026 živě ověřeny vlastním klíčem. Tarif a projektové kvóty ještě musí potvrdit vlastník. Jde o samostatný experiment; nemění cílovou HTTP architekturu a nepřebírá čekající implementaci #70. Rozhodnutí a hranice popisuje [ADR-008](adr/008-llm-read-poc.md). Čísla ADR-002 až ADR-007 používá souběžná dokumentace v #74.

Čtecí stdio nyní zahrnuje také `search_rooms`, `find_available_rooms` a `check_conflicts`. [A-01 PoC](AI-POC.md) propojuje v terminálu vyměnitelný LLM adapter s těmito nástroji; výpis budov i hledání dostupnosti byly 21. 10. 2026 živě ověřeny vlastním klíčem. Tarif a projektové kvóty ještě musí potvrdit vlastník. Jde o samostatný experiment; nemění cílovou HTTP architekturu. Při původním návrhu čekal #70 na opravu, ale od 22. 10. je přijatý a aktualizovaný PoC tento základ obsahuje. Rozhodnutí a hranice popisuje [ADR-008](adr/008-llm-read-poc.md). ADR-002 až ADR-007 jsou již přijaté v dokumentaci z #81; původní #74 byl nahrazen.

## Jak zkoušet MCP nyní

Spusť plný režim API, vytvoř MCP `.env` pomocí `setup:full`, sestav projekt a spusť `pnpm mcp:inspect`. Inspector obdrží Node proces s `.env` a `dist/server.js`. Lokální stdio používá `EVENTOS_TOKEN` nebo demo e-mail/heslo; toto je vývojový režim jednoho uživatele. `.env` patří na tvůj počítač, ne do gitu.

`pnpm mcp:stdio` je připravený příkaz pro stdio klienta. Pro klienta, který potřebuje absolutní příkaz, nastav Node executable a argumenty `--env-file-if-exists=<absolutní apps/mcp/.env>` a `<absolutní apps/mcp/dist/server.js>`.

HTTP klient se připojuje po `pnpm build` a `pnpm mcp:http`. Server poslouchá na `127.0.0.1` a portu `MCP_PORT` (výchozí 3001), cesta je `POST /mcp`. Každý požadavek musí mít `Authorization: Bearer <access token>`. Pokud požadavek obsahuje `Origin`, musí jít o `http://127.0.0.1:<port>`, `http://localhost:<port>`, nebo o hodnotu ze seznamu `MCP_ALLOWED_ORIGINS`. Cizí původ končí 403 ještě před ověřením tokenu a nástroj se nezavolá. Chybějící `Origin` je v pořádku pro nativního klienta. Server token ověří přes `GET /auth/me`, založí samostatnou MCP instanci a do API pošle jen tento token. `EVENTOS_TOKEN`, `EVENTOS_EMAIL` a `EVENTOS_PASSWORD` se v HTTP režimu nečtou. Chybějící nebo neplatný token skončí 401 a nástroj se nezavolá. Dva souběžné požadavky nesdílejí klienta. Nástroje zůstávají stejné čtecí katalogové nástroje jako ve stdio; HTTP režim nepřidává zápis ani servisní účet.

## HTTP a AI zápisy

Streamable HTTP transport je připravený pro A-11. Každý uživatel má samostatného klienta a Bearer token; žádná fallback demo identita. Požadavky A/B zůstávají oddělené i při souběhu. API ověřuje současnou roli z DB.

A-20 vrací persistované návrhy základních zápisů. A-21 přidá potvrzení se současnou kontrolou práv a konfliktů; A-23 doplní přesuny, historii a notifikace. Backend confirm volá stejné business služby s důvěryhodným ActorContext, žádný zvýšený servisní účet. Opakované potvrzení je idempotentní. [Pravidla AI](DOMAIN.md#ai-potvrzení) jsou závazná i pro externího klienta.
