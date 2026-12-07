# EventOS pro univerzitu

## Manažerské shrnutí

Univerzitní akce dnes propojují několik úkolů, které se často řeší odděleně. Organizátor hledá prostor a prochází rozvrh, správce rozhoduje žádosti a účastníci potřebují vědět, zda mají místo a kam mají přijít. Při přesunu se práce opakuje a každá skupina může dostat jinou informaci.

EventOS spojuje výběr místnosti, rezervaci a komunikaci s účastníky. Vychází z rozvrhů UHK STAG a zohledňuje místní rezervace a blokace. Organizátor vidí konkrétní důvod kolize a může hledat nový termín. Při přesunu zůstávají přihlášení účastníci u stejné akce. Rozhraní i AI používají stejná pravidla a zápis z AI schvaluje uživatel.

Pro převzetí řešení předvádíme celý postup od vyhledání prostoru po zveřejnění a přihlášení člena. Události ze STAG jsou zdrojem dostupnosti. Rezervace EventOS se ukládají do vlastní databáze; závazné propojení s rezervačním procesem univerzity je rozhodnutí pro pilot.

## Funkční rozsah a přejímka

| Potřeba                     | Co zákazník uvidí                                                                     | Ověření                                                             |
| --------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Vybrat vhodný prostor       | Ověřený termín, kapacita a důvod, proč nelze místo nabídnout                          | UC1, prohlížeč, konflikt a neověřené pokrytí v integračních testech |
| Naplánovat a zveřejnit akci | Průvodce předvyplní vybraný termín. U řízených prostor správce rozhodne žádost        | UC2 a UC6, HTTP od založení po zveřejnění                           |
| Informovat účastníky        | Akce v kalendáři, přihlášení, čekací listina a oznámení o změně                       | UC3, UC4 a UC9, souběh na posledním místě a doručení                |
| Zvládnout výpadek           | Blokace označí zasaženou rezervaci. Organizátor najde alternativu a zachová přihlášky | UC5, integrační přesun a nová kontrola v okamžiku zápisu            |
| Plánovat s AI               | Odpověď vychází z nástrojů EventOS. Povolený zápis má viditelný návrh a potvrzení     | UC7, test chatu přes MCP a ověření zápisu i zákazu jiné role        |
| Spravovat službu            | Hledání účtu, správa členství, nastavení prostor a průběh synchronizace               | UC10, testy API i administrátorská obrazovka v Chromiu              |

[Model UC a obrazovky](../02-use-cases/README.md) · [Testovací postup](../05-infrastructure/README.md#integrační-testy)

## Vypořádání konzultace z 2. prosince 2026

| Připomínka                                  | Výsledek                                                                                                                                                                            |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hromadné zprávy opakují text                | Společný obsah se ukládá jednou. Příjemce má vlastní záznam s přečtením a stavem e-mailu. Migrace převádí i rozeslané zprávy v původním formátu.                                    |
| Dva lidé chtějí poslední místo              | Přihlášky zamykají stejnou akci. Test ověřuje jedno potvrzené místo, jednoho čekajícího a následný posun čekajícího.                                                                |
| Správce se ztrácí v dlouhém seznamu účtů    | Hledání podle e-mailu nebo jména probíhá v databázi, výsledky jsou stránkované. Existuje samostatný lokální vzorek 300 fiktivních účtů.                                             |
| Žádost čekající na schválení není rozlišena | Termín zůstává blokovaný a přehled obsazenosti zobrazuje stav. Cizí uživatel vidí stav bez názvu neveřejné akce nebo poznámky.                                                      |
| Co se stane s účastníky při přesunu akce    | Přihlášky zůstanou u akce. Přesun vyžadující nové schválení dočasně zavře nové přihlášky. Konflikt při přesunu uložený stav nezmění.                                                |
| Vyřazení místnosti by mohlo smazat historii | Administrátor stáhne místnost z nabídky a může ji vrátit. Existující rozvrh i historie zůstávají dohledatelné. S budoucí aktivní rezervací ji lze vyřadit až po vyřešení rezervace. |
| Akce pouze pro určitou fakultu              | Admin založí skupinu a přiřadí členy. Organizátor pro skupinu nastaví interní koncept. API členství ověřuje u akcí, kalendáře i přihlášek.                                          |
| Citlivé prostory mají vyžadovat schválení   | Admin volí pravidlo po místnostech. Na automatickou výjimku pro konkrétní roli by univerzita musela stanovit pravidla. Správce ani admin nemůže schválit vlastní žádost.            |

## Harmonogram

| Milník                           | Termín                        | Výstup                                                                      |
| -------------------------------- | ----------------------------- | --------------------------------------------------------------------------- |
| Volba tématu                     | 7. 10. podle zadání           | Univerzitní plánování akcí a napojení na STAG                               |
| První konzultace a kontrolní den | 28. 10. a 4. 11. podle zadání | Návrh procesů a průběžná ukázka dostupnosti, konfliktu a návrhu řešení      |
| Konzultace funkčního prototypu   | 2. 12.                        | Ukázka aplikace a osm kontrolních otázek výše                               |
| Přejímka a prezentace            | 9. 12. podle zadání           | Nácvik souvislého scénáře, ověřená verze kódu a funkční i technický podklad |

[Požadavky předmětu](../REQUIREMENTS.md) · [Pracovní harmonogram](../ROADMAP.md)

## Orientační kalkulace pilotu

Modelový odhad práce pro zavedení na jednu fakultu. Sazba 500 Kč/h a hodiny jsou plánovací předpoklady. Skutečné odpracované hodiny ani nabídka dodavatele z nich nevyplývají.

| Činnost                                                  |  Hodiny |          Odhad |
| -------------------------------------------------------- | ------: | -------------: |
| Ověření procesu s fakultou a konfigurace rolí a pravidel |      30 |      15 000 Kč |
| Úpravy webu, API a správy pro pilot                      |     100 |      50 000 Kč |
| Provozní integrace, import, e-mail a nasazení            |      35 |      17 500 Kč |
| Přejímací testy, ověření obnovy, předání a školení       |      55 |      27 500 Kč |
| **Celkem**                                               | **220** | **110 000 Kč** |

Průběžné položky jsou provoz webu a API, databáze se zálohami, SMTP, případná spotřeba Gemini a čas správce. Výše závisí na kapacitě, smlouvách a kvótě. Před pilotem je potřeba potvrdit provozovatele, rozhodování rezervací, uchování dat a rozpočet. Dobu plánování, počet konfliktů a spokojenost uživatelů má smysl měřit v pilotu spolu se současným ručním postupem.

[Architektura](../03-architecture/README.md) · [Návrh nasazení a provozu](../05-infrastructure/README.md) · [Scénář prezentace](../presentation/README.md)
