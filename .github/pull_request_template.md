## Co a proč

<!-- Krátký popis změny. -->

<!-- Closes #číslo pouze po dokončení balíčku; mezikrok Refs #číslo. -->

Pracovní balíček: WP-<!-- např. B-13 -->

## Jak otestovat

1.
2.

## Screenshot (u FE změn)

## Checklist (Definition of Done)

Postup pro autora i reviewera: [Code review](../docs/CODE-REVIEW.md).

- [ ] Popsaný scénář funguje v příslušném režimu (mock nebo skutečné API)
- [ ] `pnpm check` prochází, relevantní integrace je ověřená
- [ ] Změny kontraktu jsou v `packages/shared` (a FE/BE/MCP jsou s ním v souladu)
- [ ] Nové endpointy jsou vidět ve Swaggeru (`/api/docs`)
- [ ] Změny schématu DB mají migraci (`pnpm db:migrate --name ...`)
- [ ] Odstraněny odpovídající `TODO(WP-...)` komentáře / placeholdery
- [ ] Uvedena známá omezení, změna plánu má `pnpm plan:generate`
- [ ] PR zkontroloval kolega
