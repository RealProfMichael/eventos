# Prezentace EventOS

[Prezentace](eventos-business.pptx) má deset slidů pro první představení 4. 11. 2026. Stavový snímek vychází z [readiness podkladu](2026-11-04-readiness.md) a je aktualizovaný k 3. 11. podle přijatého masteru. Rozlišuje integrované čtecí AI cesty od nedokončených zápisů a dalších otevřených částí.

## Ruční demo

Použijte oddělenou lokální databázi a postup z [DEMO](../DEMO.md). Ukažte katalog a detail J1, kontrolu obsazeného termínu 18. 11. 2026, 18:00–21:00 a hledání alternativy A dne 19. 11. 2026, 18:00–21:00 Europe/Prague pro 80 osob a 180 minut. Jde o skutečné API a UI nad `FIXTURE` snapshotem STAG z 6. 10. 2026, nikoli o důkaz současné dostupnosti UHK. Ruční UI zatím nedokončuje celý navazující tok akce, rezervace a přihlášky.

Negativní příklady: `CAPACITY` pro J3, `SCHEDULE` při výuce, `UNVERIFIED_SCHEDULE` bez ověřeného pokrytí, 401 bez tokenu, 403 bez potřebné role a 404 při pokusu člena ignorovat cizí rezervaci. HTTP 200 u kontroly znamená vyhodnocení; volnost vyjadřuje výsledek `ok`.

## Čtecí AI demo

Webový AI chat #85/#86 je v masteru od 3. 11. Po přihlášení otevřete tlačítko **AI asistent** vpravo dole. Odpovědi přicházejí průběžně, nástroje ukazují ověřené výsledky a karty místností. Panel je čtecí: nepotvrzuje akce ani rezervace. Postup spuštění a chování mocku jsou v [dokumentaci chatu](../AI-CHAT.md).

Pro doložený scénář zadejte: „Najdi v budově J místnost pro 50 lidí dne 18. listopadu 2026 od 13:00 do 16:00 Europe/Prague, na celé tři hodiny. Uveď zdroj rozvrhu i počet neověřených místností.“ Ověřený výsledek měl 0 volných, 2 ověřené a 3 neověřené místnosti. Model se shodl s přihlášeným REST API a správně přiznal, že prázdný výsledek nástroje neuvádí zdroj. Data byla `FIXTURE`; toto není důkaz LIVE dostupnosti UHK. Tento scénář je oddělený od ruční alternativy A.

Prohlížečová přejímka chatu 3. 11. ověřila přihlášený panel, stream, skutečné API/MCP/REST a izolovanou testovací databázi s řízeným modelem. Google při nových pokusech vracel timeout/503; tato přejímka tedy není živým během Gemini. Dřívější jednorázový živý běh Gemini je doložen v [AI-CHAT](../AI-CHAT.md) a [AI-POC](../AI-POC.md). Vlastník ještě musí potvrdit tarif a kvóty. Potvrzený AI zápis ani přesun akce nepředvádějte jako hotovou funkci.

## Stav a důkazy

Stav masteru k 3. 11. 2026: #77, #79, #80, #85 a #86 jsou přijaté. #79 je lokální Gemini CLI přes MCP stdio; #85/#86 přidávají autentizovaný backend a webový SSE panel. Obě AI cesty jsou pouze čtecí a A-10 zůstává částečné. #94 není v masteru a čeká na review. FE-11 prošel lokální Chromium ukázkou; #96 zůstává draftem čtecího mezikroku FE-13, nikoli celým B-14. B-14 a potvrzený AI zápis jsou nedokončené. Přijetí prezentace samo nedokládá nácvik ani celé dokončení D-07. Před prezentací ověřte aktuální master a CI. Přínosy jsou měřitelné cíle, ne výsledky.

Zdroje: [DEMO](../DEMO.md), [REQUIREMENTS](../REQUIREMENTS.md), [business popis](../01-business/README.md), [architektura MCP](../03-architecture/mcp.md).
