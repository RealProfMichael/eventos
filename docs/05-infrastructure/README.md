# 05 – Infrastruktura (Technický design)

> Pracovní balíček: **WP-D-06** (a **WP-O-01** pro produkční build).

## Vývojové prostředí

| Služba | Jak běží | Port |
|---|---|---|
| PostgreSQL 17 | Docker (`docker-compose.yml`) | 5432 |
| Mailpit (fiktivní e-maily) | Docker | 1025 SMTP, 8025 UI |
| Adminer | Docker | 8080 |
| API (NestJS) | `pnpm dev` | 3000 |
| Web (Vite) | `pnpm dev` | 5173 (proxy `/api` → 3000) |
| MCP server | stdio (`pnpm mcp:inspect`), později HTTP | 3001 |

## CI

GitHub Actions (`.github/workflows/ci.yml`): install → lint → format check → typecheck → test → build na každý PR a push do `main`.

## Prezentace / produkce

<!-- TODO(WP-O-01): Dockerfile pro api, web (nginx), mcp; compose profil `full`; volitelně nasazení -->

## Bezpečnost

- JWT (HS256), hesla bcrypt, role kontrolované globálním guardem.
- AI/MCP nemá vlastní práva – volá API s tokenem přihlášeného uživatele, zápisy potvrzuje uživatel.
- Tajné klíče jen v `.env` (mimo git).
