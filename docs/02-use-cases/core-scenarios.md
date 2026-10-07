# Scénáře pro návrh a ověření

Návrh vychází z [pravidel systému](../DOMAIN.md). Každý scénář má ruční cestu; AI je druhý způsob ovládání. WP-D-03 doplní samostatné UC a vizuální návrhy podle konzultace.

## UC1 – Hledání vhodné místnosti

Organizátor zadá datum, časové okno, délku, počet účastníků a volitelné vybavení. Systém vybere aktivní místnosti s dostatečnou kapacitou a ověřeným pokrytím, odečte STAG, aktivní rezervace a blokace a seřadí kandidáty se zdůvodněním. Uživatel vybere interval a přejde na průvodce. Bez vhodného výsledku nabídne změnu zadání; neověřená data vysvětlí, nezamění je za volno.

Návrh obrazovky: vlevo formulář `Datum | Od–do | Délka | Lidé | Budova | Vybavení`, vpravo karty `Místnost | kapacita | slot | důvod | zdroj | Vybrat`. AI používá `find_available_rooms`; při nejasném datu si vyžádá upřesnění.

## UC2 – Akce a rezervace

Organizátor vyplní název, popis, viditelnost a limity, vybere místnost/čas a zkontroluje souhrn. Server vytvoří DRAFT a rezervaci po kontrole současných dat. PENDING zobrazí čekání na správce; CONFIRMED umožní publikovat. Při závodu o místnost zobrazí 409 a nové alternativy, zachová vyplněný formulář. Více navazujících REST kroků UI popíše a při selhání rezervace ponechá opravitelný draft.

Návrh: `1 Detaily → 2 Čas → 3 Prostor → 4 Souhrn`, finální souhrn uvádí pražský čas, zdroj, kapacitu a stav schválení. AI vytvoří persistovaný návrh; úspěch oznámí až po confirm.

## UC3 – Kalendář

Přihlášený uživatel volí týden/měsíc a filtry budovy, místnosti a vlastních akcí. Vidí pouze zpřístupněné akce, klikem otevře detail. Rozvrh konkrétní místnosti řeší UC11, nikoli záměna kalendáře akcí za katalog všech vyučovacích hodin. Načítání a chyba mají viditelný stav.

Návrh: `Období | Budova | Místnost | Moje`, pod nimi kalendář s odlišeným stavem rezervace. AI může vypsat dostupné akce nebo vlastní rezervace.

## UC4 – Detail a přihláška

Člen otevře zveřejněnou dostupnou akci a zkontroluje čas, místnost, zbývající kapacitu a stav registrací. Přihlášením získá REGISTERED nebo WAITLISTED; výsledek potvrdí server. Odhlášení uvolní místo a posune první čekající. Opakovaná žádost nevytvoří duplicitu. Cizí draft ani seznam účastníků se členovi nezpřístupní.

Návrh: `Název a organizátor | Kdy/kde | Popis | Volná místa | Přihlásit/Odhlásit | Můj stav`. AI `register_for_event` používá potvrzený návrh se stejnými podmínkami.

## UC5 – Přesun a alternativy

Organizátor vidí konflikt nebo zadá změnu. Systém navrhne jiný prostor ve stejném čase a případně jiný čas, včetně důvodů. Uživatel zvolí alternativu a potvrdí souhrn; server znovu ověří dostupnost pod zámky. Selhání zachová původní rezervaci. Přesun do schvalovaného prostoru zavře registrace do rozhodnutí.

Návrh: `Současná rezervace a důvod změny | Alternativy | Dopad na účastníky | Potvrdit`. AI postupuje čtení alternativ → návrh přesunu → uživatelské confirm; notify je samostatný potvrzený krok.

## UC6 – Rozhodnutí správce

Správce otevře PENDING frontu, zkontroluje žadatele, prostor, interval a konflikty. Schválení znovu kontroluje dostupnost, zamítnutí zaznamená vysvětlení. Organizátor dostane změnu stavu. Správce nevstupuje do cizího obsahu jako jeho vlastník.

Návrh: `Fronta | Detail žádosti | Aktuální obsazenost | Důvod | Schválit/Zamítnout`. AI ve svém prvním rozsahu pomáhá číst a vysvětlit žádost; rozhodnutí zůstává dostupné ručně.

## UC7–UC11 – Navazující scénáře

| UC                | Ruční scénář                                                                | Chybová cesta / důkaz                                                    |
| ----------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| UC7 AI            | chat zobrazuje tools, přesný návrh a Potvrdit/Zrušit                        | timeout, expirovaný návrh, dvě současná confirm                          |
| UC8 historie      | vlastník/admin čte původní a nové hodnoty s USER/AI/SYSTEM                  | odmítnutí cizí historie, rollback nevytvoří audit                        |
| UC9 notifikace    | člen čte svoje zprávy, označí přečtení; organizátor pošle zprávu účastníkům | selhání SMTP zachová uloženou zprávu                                     |
| UC10 administrace | admin mění role a spustí sync; správce přidá výpadek                        | nová role platí i pro starý token, chybný sync nezveřejní poloviční data |
| UC11 katalog      | každý filtruje a otevře detail s rozvrhem a coverage                        | prázdný katalog, neznámá místnost, neověřené období                      |

Čísla UC se nemění při přidání alternativního scénáře. D-03 mapuje každý finální návrh na API, balíčky a skutečný důkaz realizace.
