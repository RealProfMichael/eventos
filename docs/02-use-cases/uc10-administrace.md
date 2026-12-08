# UC10 – Administrace (uživatelé, STAG synchronizace, blokace)

**Aktér:** Admin (uživatelé, synchronizace, blokace); správce prostor (blokace) **Priorita:** střední
**Předpoklady:** uživatel je přihlášen jako ADMIN, resp. SPACE_MANAGER pro blokace. Role se čte z databáze při **každém** požadavku, skrytý prvek UI autorizaci nenahrazuje.
**Výsledek:** upravené role, proběhlá synchronizace se známým výsledkem nebo evidovaný výpadek místnosti.

## Hlavní scénář

**A. Uživatelé a role (admin)**

1. Admin otevře `/admin`, zvolí **Spravovat účty** a vyhledá uživatele podle části jména nebo e-mailu. Při více výsledcích je prochází po stránkách.
2. Ve správě účtu změní roli, e-mail, heslo, stav účtu nebo členství ve skupině. Změna se zapíše s auditem.
3. Nová role platí **od dalšího požadavku, i pro stále platný starý token**; UI po změně role vyčistí cache předchozích dat.

**B. Synchronizace STAG (admin)**

4. Záložka **STAG synchronizace** ukazuje poslední běhy (`SyncRun`): čas, výsledek, pokrytí (`coveredFrom`, `coveredTo`, `syncedAt`, zdroj).
5. Admin spustí ruční synchronizaci. Systém celý podklad **načte a validuje před zápisem** a každou místnost aktualizuje atomicky pod zámkem. Zmizelé položky odstraní a až poté potvrdí nové pokrytí. Naplánovaný běh (cron) dělá totéž.
6. Synchronizace zachová lokální rezervace, ruční vyřazení a nastavení schvalování.

**C. Blokace místnosti (správce nebo admin)**

7. Záložka **Blokace**: správce vybere místnost, interval a důvod a blokaci uloží.
8. Systém najde kolidující rezervace. Blokace je skutečný výpadek a **smí překrýt existující rezervaci**. Zasažené rezervace zůstanou dohledatelné, přihlašování zasažených akcí se zavře a organizátoři dostanou upozornění s možností hledat alternativy ([UC5](uc05-zmena-rezervace-a-alternativy.md)).
9. Odstranění blokace akci ani přihlašování **samo neotevře**; musí je ověřit a obnovit organizátor.

**D. Pravidla místnosti a skupiny (admin)**

10. Ve **Správě místností** vyhledá admin prostor a upraví pravidlo schvalování. Místnost může z nabídky vyřadit nebo později vrátit. Přímý odkaz na místnost a její historie zůstávají.
11. Pod **Skupiny pro interní akce** založí admin skupinu a v detailu účtů přiřadí členy. Organizátor může skupinu zvolit u konceptu s interní viditelností.

## Alternativní scénáře / výjimky

- 2a. Admin chce změnit vlastní roli → API požadavek odmítne.
- 10a. Místnost má budoucí aktivní rezervaci → vyřazení je možné až po přesunu nebo zrušení rezervace.
- 3a. Uživatel s dříve vydaným tokenem po snížení role zkusí akci, na kterou už nemá právo → API ji odmítne podle aktuální role z DB. To platí i pro vlastníka akcí: po snížení role na MEMBER ztrácí právo akci měnit, spravovat účastníky a posílat zprávy, i když je stále vlastníkem. Čtení vlastní akce, účastníků a historie mu zůstává ([UC8](uc08-historie-zmen.md)).
- 5a. STAG je nedostupný nebo data nejsou validní → **nezveřejní se částečná data**; poslední úspěšná data lze použít jen do vypršení své čerstvosti (LIVE starší 24 h = neověřená). UI zobrazí chybu běhu.
- 5b. Neznámé opakování rozvrhu → chyba importu, nesmí zmizet jako „volno“; pokrytí se neoznačí za ověřené.
- 5c. Synchronizace běží, když ji spustí druhý admin → souběh nesmí poškodit data (zámek místnosti); UI zobrazí, že běh probíhá.
- 7a. Neplatný interval (konec před začátkem), neznámá nebo neaktivní místnost → chyba validace.
- 8a. Blokace nezasahuje žádnou rezervaci → uloží se, informace „bez dopadu“.
- \*a. Správce (SPACE_MANAGER) nesmí spravovat uživatele ani spouštět synchronizaci → 403.
- \*b. Správce, který blokaci vytvoří, tím **nezískává právo měnit cizí akce**; jen rozhoduje o prostoru.

## AI ekvivalent

AI v tomto UC nezapisuje: role, synchronizaci ani blokace ovládá člověk ručně. Čtení (`get_room_schedule`, `check_conflicts`) vysvětlí dopad výpadku a následné hledání alternativ pokrývá [UC5](uc05-zmena-rezervace-a-alternativy.md) s AI.

## Wireframe

```text
┌ /admin ─────────────────────────────────────────────────────────────────────┐
│ [ Uživatelé ]  [ STAG synchronizace ]  [ Blokace ]                          │
├─────────────────────────────────────────────────────────────────────────────┤
│ Uživatelé                                                                   │
│  admin@eventos.local        ADMIN          [ změnit roli ▾ ]                │
│  organizator@eventos.local  ORGANIZER      [ změnit roli ▾ ]                │
│  student@eventos.local      MEMBER         [ změnit roli ▾ ]                │
├─────────────────────────────────────────────────────────────────────────────┤
│ STAG synchronizace            [ Spustit synchronizaci ]                     │
│  21. 10. 2026 02:00  ✔ úspěch   315 místností · pokrytí 9/2026–1/2027       │
│  20. 10. 2026 02:00  ✖ chyba    data nebyla zveřejněna                      │
├─────────────────────────────────────────────────────────────────────────────┤
│ Blokace      Místnost [J2 ▾]  Od–do [____]  Důvod [__________] [ Přidat ]   │
│              Zasažené rezervace: 1 (Hackathon, 22. 10.)                     │
└─────────────────────────────────────────────────────────────────────────────┘
```

Textový návrh; po realizaci FE-24 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

`GET /users` · `PATCH /users/:id` · `POST /admin/stag/sync` · `GET /admin/stag/runs` · `/room-blocks` · událost `stag.sync.finished`, `room.blocked` · B-02, B-22, B-25, I-01, I-02, I-03, I-04, FE-24, Q-02
