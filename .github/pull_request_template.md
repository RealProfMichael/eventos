## Co a proč

<!-- Krátký popis změny. -->

Closes #<!-- číslo issue -->
Pracovní balíček: WP-<!-- např. B-13 -->

## Jak otestovat

1.
2.

## Screenshot (u FE změn)

## Checklist (Definition of Done)

- [ ] Funguje lokálně (`pnpm dev`)
- [ ] `pnpm lint`, `pnpm typecheck` a `pnpm test` prochází
- [ ] Změny kontraktu jsou v `packages/shared` (a FE/BE/MCP jsou s ním v souladu)
- [ ] Nové endpointy jsou vidět ve Swaggeru (`/api/docs`)
- [ ] Změny schématu DB mají migraci (`pnpm db:migrate --name ...`)
- [ ] Odstraněny odpovídající `TODO(WP-...)` komentáře / placeholdery
