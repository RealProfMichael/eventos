# EventOS

**Chytrý univerzitní systém pro plánování a operativní správu akcí na UHK.**
Projekt předmětu *Moderní informační systémy* (MOIS, 2026/27).

Uživatel chce uspořádat akci pro 50 lidí – EventOS najde vhodnou volnou místnost (reálná data budov, místností a rozvrhů z **UHK STAG API**), zkontroluje konflikty, rezervuje ji, umožní přihlašování účastníků a při změně (výpadek místnosti, posun času) najde alternativu. Všechno jde udělat ručně v UI, nebo přes **AI asistenta**, který aplikaci ovládá přes náš vlastní **MCP server**.

| | |
|---|---|
| Frontend | React 19 + Vite + TypeScript, Tailwind, TanStack Query (SPA) |
| Backend | NestJS (modulární monolit) + Prisma + PostgreSQL |
| AI | Vlastní MCP server (`apps/mcp`) + AI chat (Vercel AI SDK, Gemini) |
| Integrace | UHK STAG REST API (`stagws.uhk.cz`) |
| Infra | pnpm monorepo, Turborepo, Docker Compose, GitHub Actions |

📋 **Plán, architektura a všechny pracovní balíčky: [docs/ROADMAP.md](docs/ROADMAP.md)**
🤝 **Jak spolupracujeme (git workflow): [CONTRIBUTING.md](CONTRIBUTING.md)**

---

## Rychlý start

**Potřebuješ:** [Node.js 24 LTS](https://nodejs.org), [pnpm 10](https://pnpm.io/installation) (`npm i -g pnpm`), [Docker Desktop](https://www.docker.com/products/docker-desktop/), Git.

```bash
git clone <url-repa> eventos && cd eventos
pnpm install

# konfigurace (jednou)
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

pnpm db:up        # Postgres + Mailpit + Adminer v Dockeru
pnpm db:migrate   # vytvoří tabulky
pnpm db:seed      # demo uživatelé + reálné místnosti UHK ze STAG fixtures
pnpm dev          # spustí web, api i mcp (watch)
```

> **Windows:** pokud PowerShell hlásí *„running scripts is disabled“*, spusť jednou
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. Místo `cp` použij `copy`.

| Co | URL |
|---|---|
| Web aplikace | http://localhost:5173 |
| API | http://localhost:3000/api |
| Swagger (dokumentace API) | http://localhost:3000/api/docs |
| Mailpit (fiktivní e-maily) | http://localhost:8025 |
| Adminer (DB, server `postgres`, user/heslo `eventos`) | http://localhost:8080 |

### Demo účty (heslo `eventos123`)

| E-mail | Role |
|---|---|
| `admin@eventos.local` | Administrátor |
| `spravce@eventos.local` | Správce prostor |
| `organizator@eventos.local` | Organizátor |
| `student@eventos.local`, `student2@eventos.local` | Člen / student |

### Užitečné příkazy

```bash
pnpm lint / pnpm typecheck / pnpm test / pnpm build
pnpm db:reset          # smaže DB, znovu migruje a seeduje
pnpm db:studio         # Prisma Studio – prohlížení dat
pnpm mcp:inspect       # MCP Inspector – vyzkoušení nástrojů AI (API musí běžet)
pnpm issues:dry-run    # náhled GitHub Issues ze scripts/work-packages.json
```

Frontend bez backendu: v `apps/web/.env.local` nastav `VITE_USE_MOCKS=true` (mocky v `apps/web/src/mocks`).

---

## Struktura

```
apps/
  api/     NestJS – src/modules/<modul> (auth, catalog, stag-sync, availability, events,
           reservations, registrations, notifications, audit, ai), prisma/ (schéma, seed)
  web/     React SPA – src/features/<feature> (jedna složka = jedna oblast UI)
  mcp/     Vlastní MCP server – src/tools/<oblast>.ts
packages/
  shared/  Zod schémata + typy = kontrakt mezi web, api a mcp
fixtures/stag/   Uložené reálné odpovědi STAG API (vývoj a testy offline)
docs/            Funkční a technický design, ROADMAP
scripts/         Pracovní balíčky + generátor GitHub Issues
```

V kódu jsou připravené zástupné části označené `TODO(WP-XXX)` – ID odpovídá pracovnímu balíčku v [ROADMAP](docs/ROADMAP.md) a GitHub Issue.

## Tým

| Jméno | Role | Patron oblasti |
|---|---|---|
| Michal | Team leader | dokumentace, prezentace, board |
| _doplň (WP-F0-14)_ | Konfigurační manažer | repo, CI, Docker, auth |
| _doplň_ | Backend | STAG + dostupnost |
| _doplň_ | Backend | akce, rezervace, notifikace, audit |
| _doplň_ | Frontend | design systém, obrazovky |
| _doplň_ | AI / full-stack | MCP, AI chat |
