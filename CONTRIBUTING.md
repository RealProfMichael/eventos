# Jak spolupracujeme

Cíl: 6 lidí v jednom repu, každý si bere úkoly podle chuti, nikdo na nikoho nečeká.

## 1. Vezmi si úkol

1. Otevři **GitHub Projects board** → sloupec **Ready**.
2. Vyber Issue `[WP-xxx]` – přednostně z aktuální fáze (label `phase:N`). Podívej se na „Závisí na“ – většinou jde začít i tak (mocky, seed data).
3. **Přiřaď se** (Assignees) a přesuň kartu do **In progress**. Jeden člověk = max. 2 rozpracované úkoly.
4. V kódu najdi `TODO(WP-xxx)` – tam začni.

## 2. Větev a commity

```bash
git switch main && git pull
git switch -c feat/WP-B-13-reservations     # feat/ fix/ docs/ chore/ + ID + krátký popis
```

Commity podle [Conventional Commits](https://www.conventionalcommits.org/):

```
feat(reservations): kontrola konfliktů při vytvoření
fix(web): oprava filtru kapacity
docs(use-cases): UC5 změna rezervace
```

Větev drž krátkou (ideálně 1–3 dny). Velký úkol (`size:L`) rozděl na víc PR.

## 3. Pull request

- PR do `main`, vyplň šablonu, napiš `Closes #<číslo issue>`.
- **1 schválení + zelené CI** (lint, format, typecheck, test, build) → **Squash and merge**.
- Review do 24 h – patron oblasti (viz README → Tým) nebo kdokoli volný.
- Před PR: `git fetch && git rebase origin/main`, pak `pnpm lint && pnpm typecheck && pnpm test`.

## 4. Pravidla, která zabrání konfliktům

| Oblast | Pravidlo |
|---|---|
| **Kontrakty** (`packages/shared`) | Změna API = nejdřív schéma v `shared`, pak implementace. Neměň cizí schéma bez domluvy v PR/chatu. |
| **Databáze** (`apps/api/prisma/schema.prisma`) | Změny v malém samostatném PR. Migrace: `pnpm db:migrate --name popis`. Při konfliktu migrací po rebase smaž svou migraci a vygeneruj ji znovu. |
| **Backend moduly** | Pracuj ve své složce `src/modules/<modul>`. Jiný modul volej jen přes jeho exportovanou service. Vedlejší efekty (notifikace, audit) emituj jako `DomainEvents` – nevolej je napřímo. |
| **Frontend** | Pracuj ve své složce `src/features/<feature>`. Společné komponenty do `src/components/ui`. Routy jen přidávej do `router.tsx` a `navigation.ts`. |
| **MCP** | Každá oblast nástrojů = vlastní soubor v `apps/mcp/src/tools`. Nástroje volají jen REST API, nikdy DB. |
| **Chybějící backend** | FE: přidej mock do `apps/web/src/mocks/handlers.ts` a jeď. |
| **Tajné klíče** | Nikdy do gitu. Jen `.env` (je v `.gitignore`); nové proměnné přidej do `.env.example`. |

## 5. Definition of Done

- [ ] Funguje lokálně
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test` prochází
- [ ] Kontrakt v `shared` odpovídá implementaci
- [ ] Nový endpoint je ve Swaggeru, nová stránka v navigaci
- [ ] Odstraněny `TODO(WP-xxx)` a placeholdery daného balíčku
- [ ] Issue přesunuto do **Done** (automaticky po merge s `Closes #`)

## 6. Používání AI při vývoji

AI asistenty používat můžete a máte. Doporučení: dej AI kontext – odkaz na Issue, `docs/ROADMAP.md`, referenční modul (`apps/api/src/modules/catalog`, `apps/web/src/features/catalog/RoomsPage.tsx`, `apps/mcp/src/tools/catalog.ts`) a příslušná schémata ze `packages/shared`. Vygenerovaný kód si přečti a otestuj dřív, než ho pošleš do PR.

## 7. Komunikace

- Denně krátký async update v týmovém chatu: *co jsem udělal / co dělám / co mě blokuje*.
- Blokuje tě něco? Napiš hned, neztrácej den. Rozhodnutí o architektuře zapiš jako ADR do `docs/adr`.
