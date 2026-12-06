# Pravidla systému

Tato pravidla jsou společná pro backend, ruční UI, mocky a AI. Popisují cílové chování; nehotové služby zůstávají `501` do přijetí svých balíčků. Implementace nesmí pravidla přizpůsobovat tomu, jak se zrovna hodí formuláři.

## Role a vlastnictví

Všechny obrazovky prototypu vyžadují přihlášení. MEMBER čte katalog a zveřejněné akce, spravuje svoje přihlášky a notifikace. ORGANIZER navíc vytváří a mění svoje akce. SPACE_MANAGER může organizovat své akce a schvalovat nebo blokovat prostory; nesmí proto automaticky měnit cizí obsah akcí. ADMIN spravuje uživatele, synchronizaci a všechny entity.

`PUBLIC` v prototypu znamená akci dostupnou všem přihlášeným členům. `INTERNAL` je přístupná organizátorovi, správci/adminovi a existujícím účastníkům; zveřejnění INTERNAL ji nezařadí do obecného seznamu. Anonymní veřejný portál je volitelné rozšíření. DRAFT čte vlastník a admin, správce vidí jen údaje potřebné pro rozhodnutí o rezervaci. Seznam účastníků a detailní audit čte vlastník/admin; uživatel vidí vlastní přihlášku.

Role se načítá z databáze při každém API požadavku. UI pouze pomáhá navigovat; autorizaci nelze nahradit skrytým tlačítkem. Identita organizátora/žadatele se bere z ověřeného uživatele, nikoli z těla požadavku. Vlastnictví musí ověřovat service. Změna role nebo odhlášení nesmí zachovat data předchozího uživatele v cache.

Zrušenou akci dále vidí vlastník/admin a její dosavadní účastníci, aby mohli přečíst výsledek a upozornění.

## Čas, rozvrhy a volno

V API a DB ukládáme UTC, UI zobrazuje `Europe/Prague`. Interval je **[začátek, konec)** a začátek je vždy před koncem. Rezervace končící ve 14:00 nekoliduje s jinou začínající ve 14:00. PATCH nejprve sloučí nové hranice s uloženými a ověří celý výsledný interval.

STAG poskytuje výuku, jednorázové rezervace, zkoušky a blokace R/J/Z/G/B. Druh B (`typAkce=Blokace`) byl ověřen živým čtením 19. 10. 2026 a nesmí se odfiltrovat; regresní vzorek je ve `fixtures/stag/edge-cases/room-block.json`. `roakIdno` i semestr mohou být null; identifikátor zdrojové položky je `sourceKey`. Hodnota `nekonaSe` ano/true/1 ruší celé konání; datované výjimky Nekoná se/Odpadá ruší jen konkrétní datum a Koná se ho výslovně ponechá. Neznámá výjimka zastaví import. Jednorázový výskyt může mít `datum` nebo `tydenZkr=J` a shodné `datumOd/datumDo`. Neznámé opakování je chyba importu, nesmí zmizet jako údajné volno.

Pokrytí se eviduje pro každou místnost (`coveredFrom`, `coveredTo`, `syncedAt`, `source`). Interval musí být celý uvnitř ověřeného období. LIVE data starší 24 hodin jsou neověřená; FIXTURE je přiznaný offline režim v daném období, nikoli aktuální stav univerzity. Místnost bez rozvrhu může být v katalogu, ale nelze ji označit jako volnou. Vyhledávání i rezervace vrátí `UNVERIFIED_SCHEDULE` se srozumitelným důvodem.

Synchronizace načte a validuje celý podklad před zápisem. Jednu místnost aktualizuje atomicky pod zámkem, odstraní zmizelé položky a až pak potvrdí nové pokrytí. Při chybě se nezveřejní částečná data; poslední úspěšná data mohou být použita pouze do vypršení své čerstvosti. Synchronizace nesmaže lokální rezervace.

Orchestrace I-04 eviduje dlouhý běh odděleně od těchto atomických importů. Pokud jedna místnost selže, její data a čerstvost se nezmění; úspěšné importy jiných místností zůstanou uložené a celý běh je označen failed s výsledkem každé místnosti. Není to globální rollback všech budov. Dokončení a podklad opakovatelné události jsou uložené v SyncRun; starý proces po převzetí prošlé lease nesmí dál zapisovat. Podrobnosti jsou v [I-04](STAG-SYNC-RUNS.md).

## Akce a rezervace

Živý katalog ukládá všechny načtené místnosti, ale pro plánování aktivuje jen platné učebny/laboratoře U/L ze společného fondu, s kladnou kapacitou a známou jednoznačnou externí identitou. Jde o konzervativní pravidlo EventOS, nikoli oficiální rezervovatelnost na UHK. Aliasy stejné identity jsou neaktivní a bez ověřeného pokrytí, včetně vazby na zmizelý kód s dosavadní rezervací. Místnosti LOCAL import nepřepisuje. Podrobnosti a změny identity řeší [živý katalog](STAG-CATALOG.md).

Akce vzniká jako DRAFT. V základním scénáři má nejvýše jednu aktivní rezervaci; zrušené/zamítnuté záznamy tvoří historii. Vícedenní nebo víceprostorové akce nejsou první implementace. Publikace vyžaduje jednu CONFIRMED rezervaci, aktivní místnost, ověřený rozvrh a bezkonfliktní interval. PUBLISHED může být dokončena po skončení nebo zrušena; CANCELLED/COMPLETED jsou konečné a needitují se jako budoucí akce.

PENDING i CONFIRMED blokují místnost. `requiresApproval=true` vede na PENDING, ostatní bezkonfliktní žádosti na CONFIRMED. Správce při schválení znovu kontroluje rozvrh a konflikty. Zamítnutí či zrušení uvolní prostor. PENDING neexpiruje automaticky; správce musí žádost rozhodnout, organizátor ji může stáhnout. Automatické expirační pravidlo by vyžadovalo samostatný návrh.

Zrušení samotné rezervace zavře přihlašování, ale nezruší akci ani její účastníky.
Opakované zrušení stejné rezervace je beze změn a dalšího auditu. Vytvoření náhradní
rezervace přihlašování samo neotevře; organizátor ho obnoví až po ověření podmínek.

`expectedAttendees` a případný `capacityLimit` jsou kladné a nesmějí převýšit kapacitu rezervované místnosti. Pokud limit chybí, pro přihlášky platí `expectedAttendees`. Při změně do menší místnosti musí nový limit stále pojmout již REGISTERED účastníky. Do čekací listiny se existující účastníci nepřesouvají potichu.

Změna času nebo místnosti provede všechny kontroly znovu, ale ignoruje vlastní měněnou rezervaci. Přesun do schvalovaného prostoru se vrátí na PENDING a do schválení zavře přihlašování. Při selhání zůstává původní rezervace zachována. Zrušení akce v jedné transakci zavře registrace, zruší aktivní rezervaci a přihlášky a vytvoří audit; notifikace následují po commitu.

## Přihlášky, výpadky a historie

Přihlásit se lze jen na budoucí PUBLISHED akci s otevřeným přihlašováním, potvrzenou rezervací a oprávněním ji vidět. Jedinečnost je `(eventId,userId)`. Plná kapacita vede na WAITLISTED. Uvolněné místo obsadí první čekající podle času vytvoření a ID; znovupřihlášení zrušeného záznamu nastaví nový čas vstupu do fronty. Souběžné přihlášky zamykají stejnou akci.

Blokace místnosti je skutečný provozní výpadek a smí překrýt již existující rezervaci. Zasažené rezervace zůstávají dohledatelné, přihlašování zasažených akcí se zavře a organizátor dostane upozornění s možností hledat alternativy. UI odvodí upozornění „Vyžaduje změnu“ z konfliktu, nevymýšlí další stav rezervace. Odstranění blokace samo akci ani registrace neotevře; organizátor musí ověřit a obnovit stav.

Audit vzniká ve stejné transakci jako změna a obsahuje původní/nové hodnoty a aktéra USER/AI/SYSTEM. Po commitu se odešle typovaná doménová událost pro notifikace. SMTP selhání nesmí vrátit databázovou změnu zpět; uložená notifikace se zachová pro opakování. Paměťový event bus sám nezaručuje doručení po pádu procesu; B-23 musí vyřešit perzistenci doručení/retry před označením za hotové.

## AI potvrzení

AI čte dostupnost a navrhuje validovaný `AiAction`, který patří jednomu uživateli a expiruje po 10 minutách. Návrh nic nerezervuje a neznamená příslib dostupnosti. UI zobrazí přesný zásah včetně místnosti, českého času a případného upozornění; uživatel jej potvrdí nebo zruší.

Confirm znovu načte současnou roli, stav návrhu, platnost a aktuální konflikty. Provedení změny, audit s `actorType=AI` a přechod návrhu do EXECUTED musí být atomické. Dvojí confirm nesmí provést změnu dvakrát. Zastaralý návrh nebo konflikt vede na EXPIRED/FAILED a nabídku nového řešení. Běžný REST/MCP klient nemůže nastavit typ auditního aktéra libovolnou hlavičkou.

Externí MCP klient má stejné čtecí nástroje a návrhy; potvrzení probíhá v EventOS pro téhož uživatele. Žádný tool nesmí obejít potvrzení přímým zápisem do DB nebo jiným REST endpointem pod zvýšenými právy.
