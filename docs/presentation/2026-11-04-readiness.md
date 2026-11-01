# První prezentace 4. 11. 2026: stav a nácvik

Stav ověřený **1. 11. 2026**, přijatý základ `e8e1151`. Toto je pracovní podklad
pro WP-D-07, nikoli hotové slidy nebo dokončení balíčku. Novější PR posuzujte podle
aktuálního headu, schválení a CI. Zadání prezentace nadále vlastní brandto3.

## Co již patří do společné verze

- Přihlášení, role a kontrola aktuálních oprávnění proti DB.
- Katalog budov a místností, hledání v kódu, poznámce, typu, katedře a budově;
  kombinování s existujícími filtry (#83).
- Detail místnosti s obsazeností, ruční hledání volných termínů a kontrola
  konfliktů. Vybraný termín lze předat do připraveného průvodce, ale zatím tím
  nevznikne akce ani rezervace.
- Reprodukovatelný offline FIXTURE seed a ověřený demo scénář (#87), PostgreSQL,
  migrace, sdílené kontrakty, skutečné API a MCP HTTP/stdio.
- Živý katalog STAG přes CLI včetně platnosti místností a stáří i prázdného importu (#76). Katalog sám nevytváří LIVE rozvrhové pokrytí; to přidává #77.
- Časová příprava pro AI (#84), business/UC/architektura/data/infrastruktura.

Konkrétní termíny a kroky jsou v [DEMO.md](../DEMO.md). Pro ruční ukázku lze
použít alternativu A: **19. 11. 2026, 18:00–21:00 Europe/Prague, budova J,
80 osob, délka 180 minut**. U uloženého snapshotu je ověřená J1. Původní akci 18. 11. 18:00–21:00 blokuje vlastní demo rezervace. Prázdný neověřený rozvrh
neprezentovat jako volno.

## Co existuje v PR, ale ještě není přijaté

| Část                                | Stav k 1. 11.                                                                              | Podmínka přijetí                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| #77: živé rozvrhy                   | Katalog #76 je přijatý; nový head je ověřený proti masteru a připravuje se k review        | Nezávisle schválit aktuální revizi a zelené CI                               |
| #78: synchronizace a historie běhů  | Navazující aktualizovaný draft                                                             | Přijmout #77, ověřit výsledné spojení a review                               |
| #79: čtecí AI PoC                   | Opravena P2 o domýšlení LIVE/FIXTURE, lokální check/integrace a živý prázdný scénář prošly | Ev3r3st znovu ověří opravu nového headu; tarif/kvóty potvrzuje vlastník      |
| #85: AI backend přes HTTP MCP a SSE | Nová implementace prošla kontrolou; automatická integrace se skutečným MCP/REST/DB prošla  | Přijmout základ #79, aktualizovat větev a znovu ověřit konečný head          |
| #86: webový čtecí chat              | Frontendový přírůstek schválený na `b140174`, zůstává draft                                | Přijmout #85, převést na master a ověřit finální diff/CI                     |
| #88/#89: browser a integrační testy | Schválené dílčí přírůstky; autorovy drafty ponechané                                       | Sladit společný harness; celé Q-02/Q-03 dokončit po business/UI závislostech |

AI automatické testy používají řízený provider; nenahrazují živé Gemini
ověření. Živá ověření autora z 30. 10. jsou zdokumentovaná v AI PR. Po opravě #79 proběhl 1. 11. se souhlasem vlastníka další živý prázdný scénář: model správně přiznal chybějící zdroj; REST shoda i osm FIXTURE/žádný LIVE byly ověřené. Úspěšné
volání samo neprokazuje bezplatný tarif. Klíče nepatří do chatu, PR ani slidů.
FIXTURE a LIVE se rozlišují podle skutečného coverage, nikoli podle vzhledu UI.

Dodatečný pokrok 1. 11.: [#94](https://github.com/RealProfMichael/eventos/pull/94) přidává skutečné vytvoření, seznam a idempotentní zrušení rezervací. Jde o závislý draft, nikoli přijatý master. Lokálně prošel celý check a skutečná PostgreSQL integrace; přísná kontrola HTTP vytvoření akce → rezervace správně selže na dosud chybějícím B-12 (501). Tím se ruční jádro posunulo, ale celý prezentační tok ještě dokončený není.

## Vůči roadmapě máme skluz v ručním jádru

Původní cíl [fáze 2](../ROADMAP.md) na 4. 11. je **hledání → akce → rezervace →
přihláška a první potvrzený AI zápis**. Přijatý master ho zatím nesplňuje.
Čtecí chat sám tento chybějící řetězec nenahradí. Tento dokument termín ani rozsah
roadmapy neposouvá.

**Regrese CI je opravená:** po původním selhání na náhodné kolizi katalogového testu byl #92 obsahově zkontrolován kolegou a jeho podmínka celého checku ověřena i novým CI. Opravovaný soubor zůstal shodný s kontrolovaným; po výslovné jednorázové výjimce vedoucího byl přijat jako `e8e1151`. Záměrně kolidující fixture nyní ověřuje správnou OR sémantiku. Produkční hledání se nezměnilo. Při nácviku znovu ověřit poslední CI masteru.

| Priorita | Co chybí                                  | Odpovědnost / další krok                                                                                                                                                                                     |
| -------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1        | B-12 / #24, PR #80: akce                  | Issue nově převzal mojza01; PR autora tobiashocevar stále potřebuje opravit znovuotevření registrací při blokaci, přetečení integeru a integrační očekávání. Sjednotit práci, od 22. 10. není opravný commit |
| 1        | B-13 / #25: vytvoření a zrušení rezervace | RealProfMichael převzal #25; draft #94 má implementované zápisy, lokální check a skutečnou integraci. Dokončení čeká na B-12, finální propojení a review                                                     |
| 1        | B-14 / #26: přihlášky a čekací listina    | Nově přiřazené mojza01, zatím bez implementačního PR; navázat na přijaté akce/rezervace                                                                                                                      |
| 1        | FE-11 / #29 a FE-13 / #31                 | #29 nově převzal mojza01, #31 zůstává bez řešitele; dopracovat skutečné vytvoření a přihlášku, nynější placeholder není hotový UC                                                                            |
| 2        | Přijetí STAG a čtecí AI řetězce           | RealProfMichael: #77–#79; Ev3r3st: #85/#86; kolegové: review konkrétních nových headů                                                                                                                        |
| 2        | Slidy a nácvik                            | brandto3 / #57: krátký příběh, architektura, funkční demo, přiznaná omezení; prezentace zatím není v repozitáři                                                                                              |
| 3        | A-20/A-21: návrh a potvrzení zápisu       | Bez řešitelů; nejprve funkční ruční zápis a jeho testy, potom stejné služby přes AI                                                                                                                          |

Přísná Q-02 HTTP sada dnes správně selže na chybějícím B-13 s HTTP 501. Zelená
běžná integrace ověřuje stávající čtení a DB ochrany, nikoli hotové rezervování.
Povinných alespoň pět vizuálních UC je požadavek na výsledný projekt; dnešní
ukázka jej ještě nedokládá. Záznamy konzultací a potvrzení šestičlenného týmu
ověřit zvlášť, GitHub aktivita je neprokazuje.

## Bezpečný scénář první ukázky

1. Vysvětlit problém: kapacita, rozvrh, kolize a změny univerzitních akcí.
2. Přihlásit organizátora a ukázat skutečný katalog, filtry a detail místnosti.
3. Vyhledat uvedenou alternativu A, ukázat FIXTURE coverage a předání termínu.
   Otevřeně říci, že další zápisový krok se dokončuje.
4. Předvést obsazený termín a neověřené období: systém je nevydává za volno.
5. Pokud je do nácviku přijatý #85/#86, zopakovat stejné hledání přes čtecí AI
   a ukázat výsledky nástroje. Jinak označit ukázku z pracovní větve jako prototyp,
   uvést konkrétní revizi a používat samostatnou demo DB.
6. Ukázat architekturu a konkrétní testovací důkazy, potom věcně popsat další kroky.

Pracovní pořadí: **2. 11. uzavřít opravy/review základů a určit řešitele ručního
jádra; 3. 11. nacvičit a zafixovat otestovanou demo revizi; 4. 11. prezentovat
ověřenou skutečnost.** Jde o priority, nikoli příslib, že chybějící balíčky
automaticky vzniknou. Připravit offline zálohu; seed nikdy nepouštět jako tichý
fallback do LIVE DB. Čerstvý LIVE import a ověřený interval jsou nutné pro tvrzení
o současné dostupnosti UHK.
