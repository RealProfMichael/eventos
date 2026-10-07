# ADR-001: Technologický stack a architektura

**Stav:** přijato (2026-10-06)

## Kontext

Tým 6 studentů, ~9 týdnů, požadavky předmětu: SPA (doporučeně React), backend Java/Node, modulární architektura, integrace externí služby, AI ovládající aplikaci (preferováno vlastní MCP). Potřebujeme maximálně paralelní práci bez vzájemného čekání.

## Rozhodnutí

1. **TypeScript všude** – Node.js (NestJS) backend, React frontend, MCP server v TS. Sdílené typy a Zod schémata v `packages/shared`.
2. **Modulární monolit** místo microservices – jednodušší provoz a ladění, ale jasné hranice modulů a interní event bus.
3. **pnpm monorepo + Turborepo** – jeden repozitář, jeden `pnpm dev`.
4. **PostgreSQL + Prisma** – typovaný přístup k DB, migrace.
5. **STAG data synchronizujeme do vlastní DB** a rozvrh materializujeme na konkrétní výskyty.
6. **Vlastní MCP server** volající REST API s tokenem uživatele; AI chat v backendu přes Vercel AI SDK, provider **Gemini** (free tier) – vyměnitelný.
7. **Schvalování:** rezervace bez konfliktu se potvrdí automaticky, místnosti s `requiresApproval` (kapacita ≥ 100) schvaluje správce prostor.
8. **Přihlašování:** vlastní účty (seedovaní demo uživatelé), UHK SSO jen jako volitelné rozšíření.
9. **Jazyk:** UI česky, kód a commity anglicky.

## Důsledky

- + jeden jazyk, sdílené kontrakty, rychlý onboarding, AI nástroje TS ekosystém dobře znají
- + frontend a MCP mohou vyvíjet proti mockům / seed datům bez čekání na backend
- − NestJS má křivku učení (dekorátory, DI) → referenční modul `catalog` jako vzor
