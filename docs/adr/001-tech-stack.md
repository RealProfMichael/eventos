# ADR-001: Technologický stack a architektura

**Stav:** přijato, upřesněno 2026-10-07

## Kontext

Tým 6 studentů, ~9 týdnů, požadavky předmětu: SPA (doporučeně React), backend Java/Node, modulární architektura, integrace externí služby, AI ovládající aplikaci (preferováno vlastní MCP). Potřebujeme maximálně paralelní práci bez vzájemného čekání.

## Rozhodnutí

1. **TypeScript všude** – Node.js (NestJS) backend, React frontend, MCP server v TS. Sdílené typy a Zod schémata v `packages/shared`.
2. **Modulární monolit** místo microservices – jednodušší provoz a ladění, ale jasné hranice modulů a interní event bus.
3. **Node 24, pnpm 10.34.6, monorepo + Turborepo** – jeden repozitář, mock `pnpm dev`, plné API + web `pnpm dev:full`; MCP samostatně.
4. **PostgreSQL + Prisma** – typovaný přístup k DB, migrace.
5. **STAG data synchronizujeme do vlastní DB** a rozvrh materializujeme na konkrétní výskyty.
6. **Vlastní MCP server** volající REST API s tokenem uživatele; AI chat v backendu přes agent adapter. Gemini je kandidát k ověření v A-01, konkrétní provider/SDK a jeho limity se přijmou až po PoC.
7. **Schvalování:** rezervace bez konfliktu a s ověřeným rozvrhem se potvrdí automaticky, `requiresApproval` schvaluje správce prostor. Kapacita ≥100 je pouze výchozí demo heuristika mapování, nikoli univerzitní pravidlo.
8. **Přihlašování:** vlastní účty (seedovaní demo uživatelé), UHK SSO jen jako volitelné rozšíření.
9. **Jazyk:** UI česky, kód a commity anglicky.

## Důsledky

- - jeden jazyk, sdílené kontrakty, rychlý onboarding, AI nástroje TS ekosystém dobře znají
- - frontend a MCP mohou vyvíjet proti mockům / seed datům bez čekání na backend
- − NestJS má křivku učení (dekorátory, DI) → referenční modul `catalog` jako vzor
- Souběh chrání společné transakční zámky a PostgreSQL exclusion constraint; audit se ukládá ve zdrojové transakci.
- AI návrh se ukládá do DB, potvrzení znovu ověří práva a dostupnost; HTTP transport se implementuje před agentem.
