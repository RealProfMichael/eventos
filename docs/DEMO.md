# Demo a důkazy kvality

Základ ukáže skutečné přihlášení, hledání místností, kontrolu konfliktů a detail s týdenní obsazeností přes UI i API/Swagger. Výběr předá konkrétní termín budoucímu průvodci; zápisy akcí a rezervací zatím nejsou hotové. Neprezentujte placeholdery ani mocky jako hotový systém. Přesný postup a hranice jsou v [návodu](ROOM-SEARCH.md).

## Reprodukovatelný datový základ

Po `db:deploy` a `db:seed` jsou v DB 315 místností, osmi místnostem se materializuje rozvrh ve fixním období a existuje Hackathon FIM 2026 v J1 dne 18. 11. 2026, 18:00–21:00 Praha. Seed před vytvořením ověřuje, že nekoliduje s uloženou výukou. Zdroj rozvrhu je FIXTURE; živé tvrzení vyžaduje úspěšný I-03 a označení LIVE.

Přihlaste se organizátorem, v katalogu najděte J1 a přes Swagger zavolejte obsazenost pro `2026-11-18T00:00:00Z` až `2026-11-19T00:00:00Z`. Ukáže STAG i vlastní rezervaci a ověřené pokrytí. Místnost bez fixture rozvrhu musí vrátit `verified=false`, i když items neobsahuje žádnou výuku.

## Kontrolní den: ruční a AI jádro

1. Organizátor hledá místnost pro 50 lidí ve středu, zadá datum 18. 11. a konkrétní čas. Výsledek uvádí zdroj a důvod vhodnosti; obsazenou místnost vysvětlí.
2. Vytvoří akci, rezervuje skutečně volný prostor a publikuje. Člen se přihlásí, plná kapacita vede na čekací listinu.
3. Stejné hledání požádá přes AI. Asistent navrhne akci/rezervaci; uživatel vidí konkrétní návrh, potvrzením proběhne zápis a audit AI.
4. Dva souběžné pokusy o stejnou místnost uspějí právě jednou. Člen přímým REST voláním nezíská právo organizátora.

Konkrétní volný slot pro tuto část se vybere z tehdejších LIVE dat; nezaručujeme ho z pouhého textu scénáře. Bez připojení použijeme přiznaný fixture režim.

## Finální odlišení projektu

Správce nahlásí výpadek rezervované místnosti. Organizátor dostane upozornění, najde alternativy, ručně nebo přes potvrzený AI návrh přesune akci a upozorní přihlášené účastníky. Historie spojí původní stav, důvod, přesun a aktéra. Stejný příběh je přístupný bez AI.

K prezentaci přiložte ověřené CI, datum živého importu, přehled realizovaných UC, záznamy dvou konzultací a vysvětlení hranic prototypu. Nacvičte i neověřený rozvrh, výpadek LLM a konflikt vzniklý mezi návrhem a potvrzením.
