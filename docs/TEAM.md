# Tým a přebírání práce

Tým má šest členů. GitHub správce repozitáře je `RealProfMichael`; ostatní účty a rozdělení patronů se doplní po jejich potvrzení. Pozvání do soukromého repa musí každý přijmout před klonováním. Aktuální přístupy ověří vedoucí v nastavení GitHubu.

Patron poskytuje konzultaci a review. Balíček si může vzít kdokoli, každý úkol má jednoho řešitele v Issue. Doporučené rozdělení zodpovědnosti:

| Oblast                   | Co patron hlídá                            | Začátek paralelní práce       |
| ------------------------ | ------------------------------------------ | ----------------------------- |
| Koordinace a dokumentace | milníky, UC, výjimka pro šest, konzultace  | D-01/D-03 + organizace Issues |
| Data a STAG              | korektní zdroj, pokrytí a výskyty          | I-01 až I-03                  |
| Plánování a rezervace    | kapacita, konflikty a transakce            | B-10/B-11/B-12                |
| Frontend a UX            | společné komponenty a úplné ruční scénáře  | FE-01 + FE-10 proti mocku     |
| AI a MCP                 | izolace tokenů, tool kontrakty a potvrzení | A-01/A-22                     |
| Kvalita a provoz         | skutečná DB, CI, bezpečný setup a demo     | Q-04 + rozšíření testů        |

První PR každého člena přidá [profil](team/PROFILE-TEMPLATE.md) jako samostatný soubor. Díky tomu šest lidí neupravuje stejnou tabulku. Po domluvě doplní vedoucí skutečné reviewery do CODEOWNERS. Do té doby neberte automatické přiřazení vedoucího jako schválení PR; autor stále potřebuje review kolegy.

Krátká týmová kontrola dvakrát týdně: co je propojené, co blokuje jiný balíček, jaký scénář bude příště funkční. Žádný paralelní seznam úkolů mimo GitHub Issues.
