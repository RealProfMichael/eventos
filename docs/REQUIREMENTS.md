# Požadavky MOIS a hranice projektu

Podkladem je dodaná prezentace `MOIS27_c01_v1 (2).pptx` v nadřazené projektové složce a zadání EventOS od vedoucího týmu. Tento přehled přenáší její podmínky do repozitáře, aby člen nepotřeboval lokální cestu autora. Před odevzdáním ověřte případné změny zadání u vyučujícího.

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

**Šestičlenný tým potřebuje výslovné odsouhlasení:** prezentace uvádí týmy po 4–5. Vedoucí ověří výjimku a zapíše výsledek do Issue WP-F0-13. Obsah projektu sám o sobě tuto podmínku neřeší.

| Milník z prezentace          | Datum        |
| ---------------------------- | ------------ |
| Volba tématu                 | 7. 10. 2026  |
| První konzultace / návrh     | 28. 10. 2026 |
| Kontrolní den                | 4. 11. 2026  |
| Finální prezentace/odevzdání | 9. 12. 2026  |

Interní plán počítal s uzávěrkou rozšíření 25. 11. Konzultace funkčního prototypu proběhla 2. 12. Připomínky, způsob ověření a manažerský harmonogram shrnuje [podklad k odevzdání](01-business/02-final-offer.md). Původní pořadí prací a kritéria milníků jsou v [ROADMAP](ROADMAP.md).

Závazný rozsah: katalog, ověřená dostupnost, vlastní akce a rezervace, role, schvalování, přihlášky a čekací listina, kalendář, změny a alternativy, výpadky, historie, notifikace, ruční i AI ovládání. Volitelné jsou SSO, mapa, mobilní aplikace a veřejné produkční nasazení. Nepracujeme s oficiálním zápisem rezervací do STAG.

Kvalita se prokáže funkčním scénářem, důvěryhodnými daty, testy souběhu a oprávnění a srozumitelným předáním. První místo nelze zaručit technickým návrhem; hodnoticí komise posuzuje skutečný výsledek.
