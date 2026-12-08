# Požadavky MOIS a hranice projektu

EventOS vznikl v předmětu Moderní informační systémy na Univerzitě Hradec Králové. Přehled popisuje funkční a technický rozsah projektu.

| Podmínka                                          | Jak ji naplníme                                   | Důkaz při odevzdání                       |
| ------------------------------------------------- | ------------------------------------------------- | ----------------------------------------- |
| SPA s modulární architekturou                     | React, Nest moduly, sdílené kontrakty             | běžící SPA + architektonický diagram      |
| Alespoň pět vizuálně realizovaných UC             | UC1–UC6 a UC11 tvoří ruční jádro                  | skutečné obrazovky a jejich scénáře       |
| Integrace externí služby                          | živý UHK STAG import, místnosti i rozvrhy         | SyncRun, změna reálných dat, zdroj LIVE   |
| AI ovládající systém, vlastní MCP preferováno     | agent → náš MCP → REST, potvrzované zápisy        | čtení i provedená akce s auditem          |
| Funkce dostupné i bez AI                          | hledání, plánování, přesun, přihlášky, notifikace | stejný scénář ručně a přes AI             |
| Business, UC, architektura, data a infrastruktura | pět tematických složek v docs                     | dokumenty odpovídající skutečnému systému |
| Nejméně dvě konzultace                            | průběžná konzultace a kontrola funkční verze      | časová osa a vypořádání poznámek z 2. 12. |
| Prezentace pro business zadavatele                | problém, přínos, provozní scénář a ukázka         | krátká prezentace + reprodukovatelné demo |

| Milník z prezentace          | Datum        |
| ---------------------------- | ------------ |
| Volba tématu                 | 7. 10. 2026  |
| První konzultace / návrh     | 28. 10. 2026 |
| Kontrolní den                | 4. 11. 2026  |
| Finální prezentace/odevzdání | 9. 12. 2026  |

Interní plán počítal s uzávěrkou rozšíření 25. 11. Konzultace funkčního prototypu proběhla 2. 12. Připomínky, způsob ověření a manažerský harmonogram shrnuje [podklad k odevzdání](01-business/02-final-offer.md). Původní pořadí prací a kritéria milníků jsou v [ROADMAP](ROADMAP.md).

Závazný rozsah: katalog, ověřená dostupnost, vlastní akce a rezervace, role, schvalování, přihlášky a čekací listina, kalendář, změny a alternativy, výpadky, historie, notifikace, ruční i AI ovládání. Volitelné jsou SSO, mapa, mobilní aplikace a veřejné produkční nasazení. Nepracujeme s oficiálním zápisem rezervací do STAG.

Kvalitu řešení dokládají funkční scénáře, testy souběhu a oprávnění a dokumentace provozu.
