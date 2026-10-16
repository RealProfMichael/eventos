# ADR-004: AI přes návrhy a vlastní MCP

**Stav:** navrženo 2026-10-16 (zachycuje pravidla z [DOMAIN](../DOMAIN.md), část AI potvrzení; k odsouhlasení týmem)

## Kontext

Požadavky předmětu chtějí AI, které ovládá aplikaci. AI ale nesmí obejít oprávnění ani způsobit nechtěnou změnu. Návrh LLM není příslibem dostupnosti.

## Rozhodnutí

1. **Vlastní MCP server** v TypeScriptu volá **REST API** s tokenem uživatele. Nemá přístup do DB ani zvýšená práva ([ADR-001](001-tech-stack.md)).
2. **Zápis jen přes persistovaný návrh `AiAction`:** patří jednomu uživateli, platí **10 minut**, operace je validovaná schématem. Návrh nic nemění.
3. **Potvrzení je v EventOS** (human-in-the-loop). Server znovu ověří vlastníka, stav, platnost, aktuální roli, kapacitu a konflikt. Změna, audit `actorType=AI` a přechod do `EXECUTED` jsou **jedna transakce**. Opakované potvrzení je idempotentní.
4. **Typ aktéra `AI` nastavuje pouze server.** Klient ho hlavičkou nezadá.
5. **Streamable HTTP transport** s izolací tokenů vzniká **před** backend agentem (A-22 před A-11): ověřený Bearer token, instance pro klienta, žádné sdílené ani demo přihlášení.
6. **Agent v backendu** volá náš vlastní MCP přes HTTP (stejná cesta jako externí klient), má timeout a limit kroků. Klíč LLM je jen v backend `.env`.
7. **Provider LLM je za vyměnitelným adaptérem**; výběr (kandidát Gemini) a limity zapíše A-01 do samostatného ADR.

## Alternativy

- **AI volá service přímo:** obchází REST vrstvu, validace a izolaci tokenů.
- **Zápis bez potvrzení:** rychlejší, ale riziko nechtěných změn a nedohledatelné odpovědnosti.
- **Servisní účet se zvýšenými právy pro agenta:** porušuje princip jedné autorizace.

## Důsledky

- - ruční UI i AI mají jedno místo pro pravidla a audit
- - externí MCP klient je bezpečný stejným mechanismem
- − AI zápis vyžaduje dva kroky (návrh, potvrzení)
- − agent volající vlastní MCP přes HTTP přidává jednu síťovou vrstvu
