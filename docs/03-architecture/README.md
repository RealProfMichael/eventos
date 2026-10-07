# 03 – Architektura (Technický design)

> Pracovní balíček: **WP-D-04**. Výchozí návrh je v [ROADMAP.md kap. 2](../ROADMAP.md#2-architektura); zde ho rozpracujte do C4 diagramů.

## Shrnutí

- **Modulární monolit** (NestJS) – moduly v `apps/api/src/modules`, komunikace přes exportované služby a interní **event bus** (`DomainEvents` v `@eventos/shared`).
- **React SPA** (`apps/web`) – feature složky, TanStack Query, kontrakty ze `@eventos/shared`.
- **Vlastní MCP server** (`apps/mcp`) – nástroje pro AI, volají REST API s tokenem uživatele (AI nemá víc práv než uživatel).
- **STAG integrace** – periodická synchronizace do vlastní DB, materializace rozvrhových výskytů.

## C4 – Kontejnery

```mermaid
flowchart TB
    user[Uživatel] --> web[Web SPA - React]
    ext[Claude Desktop / MCP Inspector] --> mcp
    web -->|REST JSON + JWT| api[API - NestJS]
    api -->|MCP| mcp[MCP server]
    mcp -->|REST + token uživatele| api
    api --> db[(PostgreSQL)]
    api -->|HTTP| stag[UHK STAG API]
    api -->|LLM API| llm[Gemini]
    api -->|SMTP| mail[Mailpit]
```

<!-- TODO(WP-D-04): C4 komponenty pro api (moduly a jejich závislosti), sekvenční diagramy pro UC1, UC2, UC5 a AI chat -->

## Rozhodnutí (ADR)

Viz [docs/adr](../adr).
