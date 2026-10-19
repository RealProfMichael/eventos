# UC1 – Vyhledání volné místnosti

**Aktér:** Organizátor (stejně i správce prostor a admin, když organizují vlastní akci) **Priorita:** vysoká
**Předpoklady:** uživatel je přihlášen; pro hledané období existuje alespoň u některých místností ověřené pokrytí rozvrhu. Obrazovku `/search` nabízí UI organizujícím rolím (ORGANIZER, SPACE_MANAGER, ADMIN). Čtecí REST dostupnosti vyžaduje jen přihlášení, viz \*a.
**Výsledek:** uživatel zvolil konkrétní místnost a interval (`RoomSelection`) a je předán do průvodce [UC2](uc02-vytvoreni-akce-a-rezervace.md). Hledání **nic nerezervuje ani nezapisuje**.

## Hlavní scénář

1. Uživatel otevře `/search` a vyplní formulář: datum, časové okno (od–do, čas `Europe/Prague`), délku akce, počet lidí a volitelně budovu, typ místnosti a vybavení.
2. UI zkontroluje zadání proti sdíleným schématům (začátek před koncem, délka se vejde do okna, počet je kladný) a odešle `POST /availability/search`. Čas se převádí do UTC.
3. Systém vybere aktivní místnosti, které splňují **tvrdé filtry**: kapacita, budova, typ a všechno požadované vybavení.
4. Pro vybrané místnosti načte v jednom konzistentním snapshotu rozvrh STAG, aktivní rezervace (PENDING i CONFIRMED) a blokace. Interval je `[začátek, konec)`, takže rezervace končící ve 14:00 nekoliduje s akcí začínající ve 14:00.
5. Jako volné označí jen místnosti, jejichž pokrytí je úplné a aktuální (interval leží celý v `coveredFrom`–`coveredTo`, LIVE data nejsou starší 24 hodin).
6. Systém vrátí kandidáty seřazené podle skóre (přiměřená kapacita, dřívější začátek) a ke každému uvede důvod výběru a zdroj dat (LIVE / FIXTURE).
7. Uživatel vidí karty `Místnost | kapacita | volný úsek | důvod | zdroj | Vybrat`. Začátek akce může posunout v mezích volného úseku; po změně systém interval znovu zkontroluje (`POST /availability/check`).
8. Uživatel klikne na **Vybrat**. UI předá `RoomSelection` do průvodce (UC2, krok Prostor). Žádná akce ani rezervace tím nevznikne.

## Alternativní scénáře / výjimky

- 2a. Zadání je neplatné (konec před začátkem, nulový počet lidí, nejasné datum) → UI zobrazí chybu u konkrétního pole a hledání neodešle.
- 3a. Žádná místnost nevyhovuje filtrům nebo není volná → systém nabídne změnu zadání: zkrátit akci, rozšířit časové okno, zvolit jinou budovu nebo vypustit nepovinné vybavení.
- 5a. Pro část místností chybí rozvrh, interval leží mimo ověřené období nebo jsou LIVE data starší 24 hodin → místnost se **nenabídne jako volná**. Souhrn (`summary`) vysvětlí `UNVERIFIED_SCHEDULE` a důvod. FIXTURE je přiznaný offline režim v daném období, ne aktuální stav univerzity; UI to ukáže u karty.
- 7a. Mezi hledáním a potvrzením místnost obsadí někdo jiný → kontrola vrátí konflikt (`RESERVATION`, `SCHEDULE` nebo `BLOCK`) s důvodem; vyplněné zadání zůstane a uživatel může hledat znovu.
- 7b. Interval po úpravě začátku vyjde mimo volný úsek → UI nabídne jen platný rozsah, server stejně rozhodne znovu.
- 8a. Místnost je mezitím deaktivována (`INACTIVE_ROOM`) nebo je kapacita nižší než počet lidí (`CAPACITY`) → výběr se nepřijme, zobrazí se důvod.
- \*a. Uživatel není přihlášen (401) → přesměrování na přihlášení a návrat na `/search`.
- \*b. **UI a čtecí REST jsou dvě oddělená pravidla.** Položku hledání v navigaci UI skrývá členovi (MEMBER), ale `POST /availability/search` a `POST /availability/check` vyžadují pouze přihlášení, takže člen přes REST dostane 200. Skrytá položka není autorizace. Odmítnutí s 403 patří až k **zápisu** (vytvoření akce nebo rezervace, viz [UC2](uc02-vytvoreni-akce-a-rezervace.md)), nikoli k vyhledání.
- \*c. Načítání a chyba služby mají viditelný stav (načítání / chyba s možností zopakovat).

## AI ekvivalent

„Potřebuji ve středu 13–16 místnost pro 50 lidí s projektorem.“ → `find_available_rooms` (volitelně `check_conflicts`).

Při nejasném datu („příští týden někdy odpoledne“) se asistent doptá. U neověřených místností řekne, že dostupnost nelze ověřit, a nenazve je volnými. Samotný výsledek hledání není příslib dostupnosti. Pokud uživatel chce pokračovat, asistent navrhne akci a rezervaci podle [UC7](uc07-ai-asistent.md) a [UC2](uc02-vytvoreni-akce-a-rezervace.md).

## Wireframe

```text
┌ /search ───────────────────────────────────────────────────────────────────┐
│ Hledání volné místnosti                                                     │
├───────────────────────────┬─────────────────────────────────────────────────┤
│ Datum      [ 21. 10. 2026]│ ┌ J2 · Budova J ───────────── kapacita 60 ────┐ │
│ Od–do      [13:00]–[16:00]│ │ Volno 13:00–16:00 · projektor, zvuk         │ │
│ Délka      [ 3 h        ] │ │ Důvod: přiměřená kapacita, nejdřívější slot │ │
│ Lidé       [ 50         ] │ │ Zdroj: FIXTURE (ověřeno 9/2026–1/2027)      │ │
│ Budova     [ Všechny   ▾] │ │                                  [ Vybrat ] │ │
│ Typ        [ Učebna    ▾] │ └─────────────────────────────────────────────┘ │
│ Vybavení   [x] projektor  │ ┌ J3 · Budova J ───────────── kapacita 80 ────┐ │
│            [ ] počítače   │ │ Volno 13:00–15:00 · projektor               │ │
│                           │ │                                  [ Vybrat ] │ │
│        [ Hledat ]         │ └─────────────────────────────────────────────┘ │
│                           │ ⚠ 12 místností nelze ověřit (UNVERIFIED_SCHEDULE)│
└───────────────────────────┴─────────────────────────────────────────────────┘
```

Textový návrh; po realizaci FE-10 ho nahradí screenshot funkční obrazovky.

## Dotčené API / pracovní balíčky

`POST /availability/search` · `POST /availability/check` · B-04, B-10, B-11, FE-10, FE-04, Q-01 · AI: A-10 (`find_available_rooms`, `check_conflicts`), A-13 · navazuje UC2 (FE-11)
