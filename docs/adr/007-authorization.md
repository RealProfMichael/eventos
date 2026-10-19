# ADR-007: Autorizace a vlastnictví

**Stav:** navrženo 2026-10-16 (zachycuje pravidla z [DOMAIN](../DOMAIN.md), část Role a vlastnictví; k odsouhlasení týmem)

## Kontext

Systém má role MEMBER, ORGANIZER, SPACE_MANAGER a ADMIN. Správce prostor rozhoduje o rezervacích, ale nesmí automaticky měnit cizí obsah akcí. UI skrývá tlačítka, ale nesmí být jedinou zábranou.

## Rozhodnutí

1. **Role se načítá z DB při každém API požadavku.** Změna role platí od dalšího požadavku i pro starý token.
2. **Autorizaci vynucuje service** pomocí politik (`common/auth`), nikoli UI ani controller. Identita organizátora/žadatele se bere z ověřeného uživatele, nikdy z těla požadavku.
3. **Objektová oprávnění:** zápis do akce vyžaduje **současně** aktuální roli oprávněnou organizovat (ORGANIZER, SPACE_MANAGER, ADMIN) **a** vlastnictví (ADMIN smí vše). Samotné vlastnictví nestačí: po snížení role (např. na MEMBER) vlastník zápisová práva ztrácí od dalšího požadavku. Správce schvaluje/blokuje prostory, ale cizí obsah akce nemění. Čtecí práva vlastníka (DRAFT, seznam účastníků, audit vlastní akce) určuje DOMAIN a **po snížení role se nemění**: vlastník dál čte svou akci, účastníky a historii, zápis ztrácí. Tuto matici pokrývá RBAC PR #73.
4. **Viditelnost:** PUBLIC = všem přihlášeným; INTERNAL = organizátor, správce/admin, existující účastníci (neřadí se do obecného seznamu); DRAFT = vlastník a admin, správce jen údaje potřebné pro rozhodnutí. Zrušená akce zůstává dostupná vlastníkovi, adminovi a účastníkům. Cizí objekt vrací 403/404 **bez úniku údajů**.
5. Seznam účastníků a detailní audit čte vlastník/admin (viz bod 3 k vlastníkovi po snížení role); uživatel vidí vlastní přihlášku.
6. **Cache se při změně role nebo odhlášení maže** (frontend nesmí uchovat data předchozího uživatele).
7. Stejná pravidla platí pro AI a MCP; žádný zvýšený servisní účet ([ADR-004](004-ai-actions-and-mcp.md)).

## Důsledky

- - jedno místo pravidel, testovatelné politiky (B-02)
- - snížení rizika úniku dat mezi uživateli
- − jeden dotaz na roli navíc při každém požadavku
- − integrační testy musí pokrýt únik cizího DRAFT a historie (Q-02)
