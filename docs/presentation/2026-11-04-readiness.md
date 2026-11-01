# První prezentace 4. 11. 2026: stav a nácvik

Stav ověřený **1. 11. 2026**, přijatý základ `925fc60`. Toto je pracovní podklad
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
- Časová příprava pro AI (#84), business/UC/architektura/data/infrastruktura.

Konkrétní termíny a kroky jsou v [DEMO.md](../DEMO.md). Pro ruční ukázku lze
použít alternativu A: **19. 11. 2026, 18:00–21:00 Europe/Prague, budova J,
80 osob, délka 180 minut**. U uloženého snapshotu je ověřená J1. Původní akci 18. 11. 18:00–21:00 blokuje vlastní demo rezervace. Prázdný neověřený rozvrh
neprezentovat jako volno.

## Co existuje v PR, ale ještě není přijaté

| Část                                | Stav k 1. 11.                                                                                                 | Podmínka přijetí                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| #76: živý katalog STAG              | Opraven nový nález po prvním prázdném importu; vlastní check, skutečná DB integrace, upgrade a nové CI prošly | Nové review headu `7cdd902`; staré schválení `8e2898e` neplatí pro opravu    |
| #77: živé rozvrhy                   | Aktualizovaný a otestovaný závislý draft                                                                      | Přijmout #76, převést na master, znovu ověřit a samostatně schválit          |
| #78: synchronizace a historie běhů  | Navazující aktualizovaný draft                                                                                | Přijmout #77, ověřit výsledné spojení a review                               |
| #79: čtecí AI PoC                   | Konflikty vyřešené, check/integrace/nové CI prošly                                                            | Kolegiální review aktualizovaného PoC, potvrzení tarifu a kvót vlastníkem    |
| #85: AI backend přes HTTP MCP a SSE | Nová implementace prošla kontrolou; automatická integrace se skutečným MCP/REST/DB prošla                     | Přijmout základ #79, aktualizovat větev a znovu ověřit konečný head          |
| #86: webový čtecí chat              | Frontendový přírůstek schválený na `b140174`, zůstává draft                                                   | Přijmout #85, převést na master a ověřit finální diff/CI                     |
| #88/#89: browser a integrační testy | Schválené dílčí přírůstky; autorovy drafty ponechané                                                          | Sladit společný harness; celé Q-02/Q-03 dokončit po business/UI závislostech |

AI automatické testy používají řízený provider; nejsou novým živým Gemini
ověřením. Živá ověření autora z 30. 10. jsou zdokumentovaná v AI PR. Úspěšné
volání samo neprokazuje bezplatný tarif. Klíče nepatří do chatu, PR ani slidů.
FIXTURE a LIVE se rozlišují podle skutečného coverage, nikoli podle vzhledu UI.

Dodatečný pokrok 1. 11.: [#94](https://github.com/RealProfMichael/eventos/pull/94) přidává skutečné vytvoření, seznam a idempotentní zrušení rezervací. Jde o závislý draft, nikoli přijatý master. Lokálně prošlo 223 testů a skutečná PostgreSQL integrace; přísná kontrola HTTP vytvoření akce → rezervace správně selže na dosud chybějícím B-12 (501). Tím se ruční jádro posunulo, ale celý prezentační tok ještě dokončený není.

## Vůči roadmapě máme skluz v ručním jádru

Původní cíl [fáze 2](../ROADMAP.md) na 4. 11. je **hledání → akce → rezervace →
přihláška a první potvrzený AI zápis**. Přijatý master ho zatím nesplňuje.
Čtecí chat sám tento chybějící řetězec nenahradí. Tento dokument termín ani rozsah
roadmapy neposouvá.

**Nejprve stabilizovat CI:** master `925fc60` selhal na náhodné kolizi vstupů
katalogového testu (#91). Krátké c1/c2 se mohlo vyskytovat v UUID budovy, kterou
API správně také prohledává. Původní lokální a PR kontroly tuto náhodu
nezachytily. Samostatná oprava [#92](https://github.com/RealProfMichael/eventos/pull/92)
má deterministickou reprodukci, prošlý check a skutečnou DB integraci; potřebuje
zelené CI a review kolegou. Dokud není přijatá a ověřená na masteru, netvrdit,
že je CI hlavní větve zelené. Produkční hledání se kvůli chybě testu nemění.

| Priorita | Co chybí                                  | Odpovědnost / další krok                                                                                                                                   |
| -------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | B-12 / #80: akce                          | Autor tobiashocevar musí opravit znovuotevření registrací při blokaci, přetečení integeru a zastaralé integrační očekávání; od 22. 10. není opravný commit |
| 1        | B-13 / #25: vytvoření a zrušení rezervace | RealProfMichael převzal #25; draft #94 má implementované zápisy, lokální check a skutečnou integraci. Dokončení čeká na B-12, finální propojení a review   |
| 1        | B-14 / #26: přihlášky a čekací listina    | Bez řešitele a bez implementačního PR; navázat na přijaté akce/rezervace                                                                                   |
| 1        | FE-11 / #29 a FE-13 / #31                 | Bez řešitelů; dopracovat skutečné vytvoření a přihlášku, nynější placeholder není hotový UC                                                                |
| 2        | Přijetí STAG a čtecí AI řetězce           | RealProfMichael: #76–#79; Ev3r3st: #85/#86; kolegové: review konkrétních nových headů                                                                      |
| 2        | Slidy a nácvik                            | brandto3 / #57: krátký příběh, architektura, funkční demo, přiznaná omezení; prezentace zatím není v repozitáři                                            |
| 3        | A-20/A-21: návrh a potvrzení zápisu       | Bez řešitelů; nejprve funkční ruční zápis a jeho testy, potom stejné služby přes AI                                                                        |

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
