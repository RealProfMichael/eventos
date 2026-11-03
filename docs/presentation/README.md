# Prezentace EventOS

[Prezentace](eventos-business.pptx) má deset slidů pro první představení 4. 11. 2026. Osnova vychází z [readiness podkladu](2026-11-04-readiness.md); stavové slidy byly aktualizovány 2. 11. podle nové odpovědi k #95. Rozlišují přijatý master od schválených či rozpracovaných PR, které ještě nejsou integrované.

## Ruční demo

Použijte oddělenou lokální databázi a postup z [DEMO](../DEMO.md). Ukažte katalog a detail J1, kontrolu obsazeného termínu 18. 11. 2026, 18:00–21:00 a hledání alternativy A dne 19. 11. 2026, 18:00–21:00 Europe/Prague pro 80 osob a 180 minut. Jde o skutečné API a UI nad `FIXTURE` snapshotem STAG z 6. 10. 2026, nikoli o důkaz současné dostupnosti UHK. Ruční UI zatím nedokončuje celý navazující tok akce, rezervace a přihlášky.

Negativní příklady: `CAPACITY` pro J3, `SCHEDULE` při výuce, `UNVERIFIED_SCHEDULE` bez ověřeného pokrytí, 401 bez tokenu, 403 bez potřebné role a 404 při pokusu člena ignorovat cizí rezervaci. HTTP 200 u kontroly znamená vyhodnocení; volnost vyjadřuje výsledek `ok`.

## Čtecí AI demo

Čtecí PoC #79 má nové nezávislé APPROVED a čeká na přijetí kolegou. Před nácvikem ověřte aktuální master a CI. Pokud PoC ještě není integrovaný, lze ukázku z pracovní větve předvést jen jako prototyp s uvedenou revizí. Ukažte stejné hledání jako v ručním demu a rozbalte výsledek MCP včetně zdroje a coverage. AI musí rozlišit `FIXTURE` od `LIVE`.

Pokud části řetězce zůstávají v pracovní větvi, označte ukázku jako prototyp, řekněte konkrétní revizi a použijte samostatnou demo DB. Test s řízeným providerem není živým ověřením Gemini ani důkazem bezplatného tarifu. Potvrzený AI zápis ani přesun akce v této prezentaci nepředvádějte jako hotovou funkci.

## Stav a důkazy

Stavový snímek 2. 11. 2026: opravené B-12 / #80 je v masteru; #79 má nové nezávislé APPROVED a čeká na přijetí; #94 po propojení s B-12 prošel checkem, CI a HTTP tokem akce → rezervace → publikace → otevření → zrušení a jde k review. FE-11 prošel lokální Chromium ukázkou proti spojenému API, ale potřebuje vlastní PR, propojení mocků a review. B-14 / FE-13 i potvrzený AI zápis zůstávají nedokončené. Před prezentací ověřte aktuální master a CI. Přínosy jsou měřitelné cíle, ne výsledky.

Zdroje: [DEMO](../DEMO.md), [REQUIREMENTS](../REQUIREMENTS.md), [business popis](../01-business/README.md), [architektura MCP](../03-architecture/mcp.md).
