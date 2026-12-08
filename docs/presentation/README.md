# Prezentace EventOS k odevzdání

## Úvod pro zadavatele

„Když organizátor potřebuje přesunout univerzitní akci, řeší znovu dostupnost místnosti, rozvrh i to, komu dát vědět. EventOS použije rozvrh UHK, rezervace a blokace místností k nalezení ověřené alternativy. Přihlášení lidé zůstávají u stejné akce a dostanou informaci o změně.“

## Ukázka od místnosti k účastníkovi

| Krok                    | Co ukázat                                                                                                                            | Co říct                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| 1. Organizátor hledá    | V **Najít místnost** zadejte kapacitu, dobu a případně budovu. Ve výsledku ukažte zdroj a pokrytí rozvrhu.                           | „Systém předem spočítá ověřené možnosti a ukáže důvod, pokud termín nemůže nabídnout.“        |
| 2. Organizátor vytváří  | Klikněte **Vybrat a pokračovat**, doplňte název a v souhrnu ukažte předvyplněný čas a prostor. Uložte akci s rezervací.              | „Požadavek se znovu ověří v okamžiku zápisu.“                                                 |
| 3. Správce rozhoduje    | Pokud místnost vyžaduje schválení, ukažte stav v jejím rozvrhu a otevřete **Schvalování** účtem jiného správce. Schvalte žádost.     | „Čekající žádost už blokuje termín. Rozhodnutí je dohledatelné.“                              |
| 4. Člen se přihlašuje   | Organizátor zveřejní akci. V samostatném profilu člena otevřete **Kalendář**, přejděte na detail akce a potvrďte účast.              | „Člen vidí pořadatele, termín a výsledek přihlášení na jednom místě.“                         |
| 5. Organizátor přesouvá | V detailu akce otevřete úpravu rezervace. Vyberte jinou ověřenou možnost a uložte ji. Ukažte zachovanou účast a notifikaci člena.    | „Při změně místa zachováme stejnou akci i její přihlášky. Přidáme novou položku do historie.“ |
| 6. AI jako druhá cesta  | V chatu zadejte obdobný požadavek s reálným termínem, délkou a kapacitou z nácviku. Ukažte výsledek nástroje a případný návrh změny. | „Asistent pracuje se stejnou dostupností a právy. Změnu provede až po výslovném potvrzení.“   |

[Případy užití a snímky obrazovek](../02-use-cases/README.md#obrazovky-funkčního-prototypu)

## Příprava a záložní cesta

1. Připravte oddělené prostředí se schválenou verzí aplikace a účty organizátora, správce a člena. Otevřete je v oddělených profilech prohlížeče, aby měly vlastní relace.
2. Pro živou část spusťte administrátorskou synchronizaci pro vybrané budovy a období. V **Administraci** zkontrolujte výsledek běhu. Najděte budoucí termín, u kterého aplikace označí celý interval jako ověřený ze zdroje LIVE. Vyberte také místnost vyžadující schválení a ověřte si náhradní termín.
3. Použijte vlastní ukázkovou akci a nové přihlášení člena. Pokud přesun vyžaduje nové schválení, ukažte zachovanou přihlášku a následné rozhodnutí správce.
4. Asistenta předem vyzkoušejte přes web se stejným účtem. Při výpadku služby nebo vyčerpané kvótě dokončete scénář ručně.
5. Při nedostupnosti STAG použijte označený scénář **FIXTURE** v J1. Konflikt 18. 11. a ověřená alternativa 19. 11. 2026 slouží pro čtení historického testovacího scénáře. Pro ukázku vytvoření použijte připravené budoucí ověřené období nebo doložte tok snímky a integračním výsledkem.

EventOS ukládá rezervaci do vlastní databáze. Pro pilot by univerzita musela rozhodnout, jak tato rezervace naváže na její závazná pravidla. Výsledek importu STAG, zdroj dostupnosti a výsledek ověření zápisu proto ukažte odděleně.

[Synchronizace STAG](../STAG-SYNC-RUNS.md) · [Reprodukovatelný FIXTURE scénář](../DEMO.md) · [Manažerské shrnutí a kalkulace](../01-business/02-final-offer.md)

## Technická obhajoba

- **Dostupnost** vychází z pokrytí rozvrhu, rezervací a blokací. Při závodu chrání stejný interval databáze.
- **Kapacita účasti** se rozhoduje pod zámkem akce. Když zbývá jedno místo a přihlásí se dva současně, druhý je čekající.
- **Audit a notifikace** vznikají ve stejné transakci jako změna. U hromadné zprávy se společný obsah uloží jednou a každý příjemce má vlastní přečtení i stav e-mailu.
- **Skupiny a provoz prostorů** spravuje admin. Oprávnění platí i při přímém volání API. Vyřazení místnosti uchová původní záznamy.

[Vrstvy a diagramy](../03-architecture/README.md) · [Datový model](../04-data-model/README.md) · [Infrastruktura a ověření](../05-infrastructure/README.md)

## Podklady ze 4. listopadu 2026

[Business v3](eventos-business-sales-v3.pptx) · [Kratší verze v2](eventos-business-sales-v2.pptx) · [Týmový podklad](EventOS-prezentace-4-11-2026.pptx) · [Stavová prezentace](eventos-business.pptx) · [Tehdejší připravenost](2026-11-04-readiness.md)
