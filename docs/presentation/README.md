# Prezentace EventOS

[Prezentace](eventos-business.pptx) má deset slidů pro první představení 4. 11. 2026. Osnova vychází z [readiness podkladu](2026-11-04-readiness.md), jehož stavový přehled byl ověřen 1. 11. 2026. Slidy rozlišují přijatou společnou verzi od PR, které čekají na přijetí nebo nové ověření.

## Ruční demo

Použijte oddělenou lokální databázi a postup z [DEMO](../DEMO.md). Ukažte katalog a detail J1, kontrolu obsazeného termínu 18. 11. 2026, 18:00–21:00 a hledání alternativy A dne 19. 11. 2026, 18:00–21:00 Europe/Prague pro 80 osob a 180 minut. Jde o skutečné API a UI nad `FIXTURE` snapshotem STAG z 6. 10. 2026, nikoli o důkaz současné dostupnosti UHK. Výběr termínu zatím nevytváří akci ani rezervaci.

Negativní příklady: `CAPACITY` pro J3, `SCHEDULE` při výuce, `UNVERIFIED_SCHEDULE` bez ověřeného pokrytí, 401 bez tokenu, 403 bez potřebné role a 404 při pokusu člena ignorovat cizí rezervaci. HTTP 200 u kontroly znamená vyhodnocení; volnost vyjadřuje výsledek `ok`.

## Čtecí AI demo

Před nácvikem zkontrolujte přijetí a CI pro #79, #85 a #86 podle aktuálního headu. Pokud jsou přijaté, ukažte v chatu stejné hledání jako v ručním demu a rozbalte výsledek MCP včetně zdroje a coverage. AI musí rozlišit `FIXTURE` od `LIVE`.

Pokud části řetězce zůstávají v pracovní větvi, označte ukázku jako prototyp, řekněte konkrétní revizi a použijte samostatnou demo DB. Test s řízeným providerem není živým ověřením Gemini ani důkazem bezplatného tarifu. AI zápis ani přesun akce v této prezentaci nepředvádějte jako hotovou funkci.

## Stav a důkazy

Readiness dokument zachycuje stav k 1. 11. 2026. Před prezentací ověřte, zda se změnilo přijetí #77–#79 a #85–#86, stav CI a blokery B-12 až B-14 / FE-11 / FE-13. Cíl fáze 2 zahrnuje vytvoření akce, rezervaci, přihlášku a první potvrzený AI zápis; přijatá verze popsaná v podkladu tento řetězec ještě nesplňuje. Přínosy proto zůstávají měřitelnými cíli, ne výsledky.

Zdroje: [DEMO](../DEMO.md), [REQUIREMENTS](../REQUIREMENTS.md), [business popis](../01-business/README.md), [architektura MCP](../03-architecture/mcp.md).
