# UC11 – Katalog budov a místností

**Aktér:** všichni přihlášení **Priorita:** vysoká
**Předpoklady:** uživatel je přihlášen (všechny obrazovky prototypu vyžadují přihlášení). Katalog může obsahovat i místnosti **bez ověřeného rozvrhu**.
**Výsledek:** uživatel našel místnost, zná její parametry a obsazenost v týdnu včetně míry ověřenosti dat; oprávněný uživatel může ověřit konkrétní termín.

## Hlavní scénář

1. Uživatel otevře `/rooms` a vidí budovy a místnosti. Filtruje podle budovy, typu, vybavení a kapacity.
2. Otevře detail `/rooms/:id`: název, budova, kapacita, vybavení, typ a **pokrytí rozvrhu** (`coveredFrom`, `coveredTo`, `syncedAt`, zdroj LIVE / FIXTURE).
3. Detail zobrazí **týdenní timeline**: výuku a další zdroje ze STAG, aktivní rezervace EventOS a blokace. Čas je `Europe/Prague`; uživatel listuje po týdnech.
4. Soukromé názvy DRAFT akcí se v obsazenosti nezobrazují těm, kdo na ně nemají právo.
5. Uživatel zvolí konkrétní termín a nechá systém ověřit (`POST /availability/check`, čtení vyžadující jen přihlášení). Organizující role (ORGANIZER, SPACE_MANAGER, ADMIN) mohou při úspěchu předat `RoomSelection` do průvodce [UC2](uc02-vytvoreni-akce-a-rezervace.md). Zápis akce ani rezervace patří až do UC2.

## Alternativní scénáře / výjimky

- 1a. Katalog je prázdný (po filtru, nebo před první synchronizací) → prázdný stav s vysvětlením a možností filtr zrušit.
- 2a. Neznámá místnost (`/rooms/:id` neexistuje) → 404 s odkazem zpět do katalogu.
- 3a. Místnost **nemá rozvrh** nebo týden leží mimo ověřené období → timeline zobrazí „neověřeno“ s důvodem (`UNVERIFIED_SCHEDULE`), **ne volno**. Místnost je v katalogu, ale nelze ji označit jako volnou.
- 3b. LIVE data jsou starší 24 hodin → neověřená; FIXTURE je přiznaný offline režim v daném období, nikoli aktuální stav univerzity (UI to uvádí).
- 3c. Neznámé opakování rozvrhu při importu → chyba importu; období se neoznačí za ověřené.
- 5a. Termín kolizuje (výuka, rezervace, blokace, kapacita, neaktivní místnost) → UI uvede konkrétní důvod a nepředá výběr do průvodce.
- 5b. Člen (MEMBER) čte katalog, rozvrh a může ověřit termín (čtecí REST). UI mu **nenabízí pokračování do průvodce**, protože vytvoření akce a rezervace vyžaduje roli; zápis server odmítne (403). Skrytá akce v UI není autorizace.
- \*a. Načítání a chyba mají viditelný stav.
- \*b. Katalog se nevytváří ručně: data pocházejí ze synchronizace ([UC10](uc10-administrace.md)); EventOS do STAG nezapisuje a vlastní rezervace nejsou oficiální rezervací univerzity.

## AI ekvivalent

„Jaké vybavení má J2 a kdy je ve čtvrtek volná?“ → `get_room_detail`, `get_room_schedule`, popř. `check_conflicts` (čtení bez potvrzení). Asistent neověřené období výslovně uvede a neodpovídá „volno“, pokud pokrytí chybí.

## Wireframe

```text
┌ /rooms/J2 ─────────────────────────────────────────────────────────────────┐
│ J2 · Budova J · učebna · kapacita 60 · projektor, zvuk                      │
│ Pokrytí: 1. 9. 2026 – 1. 2. 2027 · zdroj FIXTURE ⚠ (přiznaný offline režim) │
├─────────────────────────────────────────────────────────────────────────────┤
│ ◀ 19.–25. 10. 2026 ▶                                                        │
│        Po      Út      St      Čt      Pá                                   │
│ 08:00  výuka   ░░░░░   výuka   ░░░░░   ░░░░░                                │
│ 13:00  ░░░░░   ░░░░░   ▓▓▓▓▓   ░░░░░   ░░░░░     ▓ rezervace EventOS        │
│ 16:00  výuka   ░░░░░   ░░░░░   výuka   ░░░░░     ░ volno                    │
├─────────────────────────────────────────────────────────────────────────────┤
│ Ověřit termín: [21. 10.] [13:00]–[16:00]  [ Ověřit a pokračovat k akci ]    │
└─────────────────────────────────────────────────────────────────────────────┘
```

Textový návrh; v době psaní už existuje funkční detail (FE-04), proto jej po review nahradí screenshot.

## Dotčené API / pracovní balíčky

katalog budov a místností a detail s obsazeností a `coverage` (B-03, B-04) · `POST /availability/check` · B-03, B-04, B-11, FE-03, FE-04, I-02, I-03 · AI: A-10 (`list_buildings`, `get_room_detail`, `get_room_schedule`)
