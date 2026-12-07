# Prezentace EventOS

Pro hlavní přednes 4. 11. 2026 použijte [business verzi v3](eventos-business-sales-v3.pptx) s jedenácti slidy. [Kratší v2](eventos-business-sales-v2.pptx) má osm slidů; [původní business podklad](EventOS-prezentace-4-11-2026.pptx) má deset slidů. Všechny obsahují poznámky pro řečníka.

[Starší stavová prezentace](eventos-business.pptx) slouží pro porovnání, nikoli jako aktuální seznam přijatých PR. Její řádky o čekajícím #94 zachycují stav před večerním přijetím #78 a #94 dne 3. 11. Stejně je potřeba číst historický [readiness podklad](2026-11-04-readiness.md). Aktuální souhrn je níže.

## Alternativní business verze

[EventOS — rozvinutá business verze](eventos-business-sales-v3.pptx) má jedenáct slidů. Zachovává celý obsah kolegova desetislidového vzoru — katalog, vyhledávání, interpretaci výsledků, AI, architekturu, technologie i další rozvoj — a rozvíjí jej do prodejnějšího příběhu: komu EventOS pomáhá, jaký problém řeší, jak se hledá vhodný prostor a co organizátor získá. Navíc přidává samostatný ruční scénář konfliktu rezervace a ověřené alternativy a přesouvá konkrétní přínosy před stručný výhled do další etapy. Vizuálně navazuje na vzor včetně grafiky, typografie, snímků rozhraní a poznámek pro přednes. Nezahlcuje hlavní příběh čísly PR ani interním stavem review; současné čtecí funkce odlišuje od budoucího plánování akcí a účastníků. Původní desetislidová verze i dosavadní v2 zůstávají vedle ní pro porovnání.

Ruční i AI výsledek je doložen nad izolovanými daty `FIXTURE`, nikoli nad aktuální dostupností UHK. Živý webový Gemini běh z 3. 11. odpovídal ručnímu REST API; podrobnosti jsou v [review důkazu k #86](https://github.com/RealProfMichael/eventos/pull/86#issuecomment-6607724771). Jednorázové ověření nezaručuje další dostupnost modelu ani kvóty.

Pro ruční ukázku použijte reprodukovatelný scénář v [DEMO](../DEMO.md): kolize rezervace J1 dne 18. 11. a ověřenou alternativu dne 19. 11. 2026. Pro AI ukázku použijte přihlášený webový chat; přesné živě ověřené vstupy a výsledky jsou v [důkazu k #86](https://github.com/RealProfMichael/eventos/pull/86#issuecomment-6607724771). Ukázka AI je čtecí a může záviset na momentální dostupnosti poskytovatele.

## Ruční demo

Použijte oddělenou lokální databázi a postup z [DEMO](../DEMO.md). Ukažte katalog a detail J1, kontrolu obsazeného termínu 18. 11. 2026, 18:00–21:00 a hledání alternativy A dne 19. 11. 2026, 18:00–21:00 Europe/Prague pro 80 osob a 180 minut. Jde o skutečné API a UI nad `FIXTURE` snapshotem STAG z 6. 10. 2026, nikoli o důkaz současné dostupnosti UHK. Ruční UI zatím nedokončuje celý navazující tok akce, rezervace a přihlášky.

Negativní příklady: `CAPACITY` pro J3, `SCHEDULE` při výuce, `UNVERIFIED_SCHEDULE` bez ověřeného pokrytí, 401 bez tokenu, 403 bez potřebné role a 404 při pokusu člena ignorovat cizí rezervaci. HTTP 200 u kontroly znamená vyhodnocení; volnost vyjadřuje výsledek `ok`.

## Čtecí AI demo

Webový AI chat #85/#86 je v masteru od 3. 11. Po přihlášení otevřete tlačítko **AI asistent** vpravo dole. Odpovědi přicházejí průběžně, nástroje ukazují ověřené výsledky a karty místností. Panel je čtecí: nepotvrzuje akce ani rezervace. Postup spuštění a chování mocku jsou v [dokumentaci chatu](../AI-CHAT.md).

Pro doložený scénář zadejte: „Najdi v budově J místnost pro 50 lidí dne 18. listopadu 2026 od 13:00 do 16:00 Europe/Prague, na celé tři hodiny. Uveď zdroj rozvrhu i počet neověřených místností.“ Dne 3. 11. prošel skutečný Gemini přes webový chat: 0 volných, 2 ověřené a 3 neověřené místnosti. Model se shodl s přihlášeným REST API a správně uvedl, že prázdný výsledek nástroje neobsahuje zdroj. Data byla `FIXTURE`; nejde o důkaz LIVE dostupnosti UHK. Tento scénář je oddělený od ruční alternativy A. Doložen je také dotaz pro 7. 11. 15:00–16:00: místnosti J3 (60 míst) a J1 (150 míst), obě volné v ověřeném pokrytí; další 3 zůstaly neověřené. Výsledky chatových nástrojů přesně odpovídaly ručnímu REST; odpovědi trvaly 38,6 s a 41,2 s. Podrobnosti jsou v [review komentáři k #86](https://github.com/RealProfMichael/eventos/pull/86#issuecomment-6607724771).

Vedle řízené prohlížečové přejímky proběhlo 3. 11. také úspěšné živé ověření webového chatu se skutečným Gemini přes React/SSE → HTTP MCP → REST nad izolovanou PostgreSQL databází. Dva dotazy se shodly s ručním REST a správně rozlišily `FIXTURE`, ověřené a neověřené místnosti. Starší timeouty/HTTP 503 jsou historické neúspěšné pokusy, nikoli výsledek tohoto běhu ani chyba aplikace. Jednorázový test nezaručuje další dostupnost modelu ani kvóty; tarif musí potvrdit vlastník. Data zůstávají `FIXTURE`, nikoli aktuální dostupnost UHK. Potvrzený AI zápis ani přesun akce nepředvádějte jako hotovou funkci.

## Stav a důkazy

Stav přijatý do masteru k večeru 3. 11. 2026: #77, #78, #79, #80, #85, #86, #94 a #98. #78 přidává admin synchronizaci, cron a evidenci běhů; automatika je výchozí vypnutá. #94 poskytuje skutečné API vytvoření a rušení rezervací nad API akcí. #79 je lokální Gemini CLI přes MCP stdio; #85/#86 přidávají autentizovaný backend a webový SSE panel. Obě AI cesty jsou pouze čtecí a A-10 zůstává částečné. FE-11 prošel dřívější lokální Chromium ukázkou, dosud ale nemá vlastní přijaté PR; #96 zůstává draftem čtecího mezikroku FE-13, nikoli celým B-14. B-14 a potvrzený AI zápis jsou nedokončené. Přijetí prezentace samo nedokládá nácvik ani celé dokončení D-07. Před prezentací ověřte aktuální master a CI. Číselná úspora času ani chybovosti zatím není změřená.

Zdroje: [DEMO](../DEMO.md), [REQUIREMENTS](../REQUIREMENTS.md), [business popis](../01-business/README.md), [architektura MCP](../03-architecture/mcp.md), [důkaz živého běhu webového chatu – review #86 z 3. 11.](https://github.com/RealProfMichael/eventos/pull/86#issuecomment-6607724771).
