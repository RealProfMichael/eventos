# ADR-003: Doménové události a doručení notifikací

**Stav:** navrženo 2026-10-16; **varianta doručení se potvrdí v B-23** (viz Rozhodnutí 4)

## Kontext

Změny (schválení, přesun, výpadek, zrušení) mají vyvolat notifikace a e-maily. Pád SMTP nesmí vrátit databázovou změnu a uložená zpráva se nesmí ztratit. Paměťový event bus sám nezaručuje doručení po pádu procesu ([DOMAIN](../DOMAIN.md)).

## Rozhodnutí

1. **Typované doménové události** ve `packages/shared`, vysílané **až po commitu** zdrojové transakce.
2. **Audit není posluchač.** Vzniká v transakci se změnou ([ADR-002](002-concurrency-and-consistency.md)).
3. Posluchač notifikací **nejprve uloží** in-app zprávu, **pak** odešle e-mail. Selhání SMTP se zaznamená a zpráva zůstane pro opakování. Posluchač je idempotentní.
4. **Doručení po pádu procesu mezi commitem a uložením zprávy** vyřeší B-23 jednou z variant:
   - **A. Transakční outbox:** zpráva se uloží ve stejné transakci jako změna a posluchač ji pouze doručuje. Odolné vůči pádu, mírně větší zásah do služeb.
   - **B. Paměťový bus + opakování uložených zpráv:** jednodušší, ale událost vzniklá těsně před pádem se může ztratit.

   **Doporučení: varianta A** pro události, kde je ztráta pro uživatele škodlivá (výpadek místnosti, zrušení akce). Konečný výběr a odůvodnění zapíše B-23.

## Důsledky

- + selhání SMTP neovlivní doménovou změnu
- + posluchači jsou oddělení od služeb
- − dokud B-23 mezeru neuzavře, **nelze doručení označit za garantované**
- − při variantě A přibývá tabulka a proces odesílání
