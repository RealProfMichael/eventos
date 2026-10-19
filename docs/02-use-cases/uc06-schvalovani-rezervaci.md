# UC6 – Schvalování rezervací

**Aktér:** Správce prostor (SPACE_MANAGER); rozhodovat může i ADMIN **Priorita:** vysoká
**Předpoklady:** uživatel je přihlášen jako SPACE_MANAGER nebo ADMIN; existují rezervace ve stavu PENDING (žádosti do prostorů s `requiresApproval=true`).
**Výsledek:** žádost je CONFIRMED (schválena) nebo zamítnuta s vysvětlením; organizátor je informován.

## Hlavní scénář

1. Správce otevře `/approvals` a vidí frontu PENDING žádostí.
2. Otevře detail: žadatel (organizátor), akce, místnost, interval v pražském čase, očekávaný počet účastníků, **aktuální obsazenost místnosti** a případné konflikty. Z DRAFT akce vidí **jen údaje nutné pro rozhodnutí** o rezervaci.
3. **Schválení:** server znovu zkontroluje rozvrh, rezervace, blokace a kapacitu a teprve pak změní stav na CONFIRMED. Emituje `reservation.approved`.
4. **Zamítnutí:** správce povinně uvede důvod, rezervace přejde do zamítnutého stavu a **místnost se uvolní**. Emituje `reservation.rejected`.
5. Organizátor dostane změnu stavu jako notifikaci ([UC9](uc09-notifikacni-centrum.md)); po schválení může akci publikovat ([UC2](uc02-vytvoreni-akce-a-rezervace.md)).
6. Rozhodnutí je zapsáno do auditu ve stejné transakci.

## Alternativní scénáře / výjimky

- 3a. Při schvalování mezitím vznikl konflikt nebo rozvrh přestal být ověřený → schválení se neprovede, správce vidí důvod (`SCHEDULE`, `RESERVATION`, `BLOCK`, `UNVERIFIED_SCHEDULE`) a může žádost zamítnout. Žádost zůstane PENDING. _(Chování po selhání schválení doménová pravidla výslovně nepopisují; viz otevřené body v README.)_
- 4a. Zamítnutí bez důvodu → chyba validace.
- 4b. Správce rozhodne dvakrát nebo žádost mezitím někdo vyřešil → server vrátí aktuální stav a duplicitní rozhodnutí neprovede.
- \*a. Organizátor mezitím žádost **stáhl** → záznam z fronty zmizí; pokus o rozhodnutí skončí srozumitelnou chybou.
- \*b. PENDING **neexpiruje** automaticky. Žádost čeká na rozhodnutí, dokud ji správce nerozhodne nebo organizátor nestáhne. Automatické vypršení by vyžadovalo samostatný návrh.
- \*c. Správce **nevstupuje do cizího obsahu jako jeho vlastník**: nemůže upravit text, kapacitu ani účastníky cizí akce, jen rozhodnout o rezervaci.
- \*d. Uživatel bez role správce/admina → 403; fronta se mu nezobrazí.

## AI ekvivalent

V prvním rozsahu AI **pomáhá číst a vysvětlit žádost**: „Proč nejde schválit žádost na J2 ve středu?“ → `check_conflicts` a `get_room_detail` nad prostorem a intervalem žádosti. `get_event` se pro cizí DRAFT **nepoužívá**: správce smí vidět jen omezená data nutná k rozhodnutí o rezervaci (žadatel, prostor, interval, očekávaný počet účastníků, konflikty) a AI nesmí získat víc než ruční UI. Čtení detailu žádosti by muselo vracet právě tato omezená data; takový nástroj v seznamu A-10 zatím není, upřesní se v A-10. Samotné rozhodnutí zůstává dostupné ručně a AI ho sama neprovádí ([UC7](uc07-ai-asistent.md)).

## Wireframe

```text
┌ /approvals ────────────────────────────────────────────────────────────────┐
│ Fronta (3)              │ Žádost #118                                       │
│ ──────────────────────  │ Žadatel:   O. Nováková (ORGANIZER)                │
│ ▸ #118 Úvod do Gitu     │ Akce:      Úvod do Gitu · 40 osob                 │
│   #121 Hackathon        │ Prostor:   A4 · St 21. 10. 2026 13:00–16:00       │
│   #123 Schůzka spolku   │                                                   │
│                         │ Aktuální obsazenost A4                            │
│                         │ 13:00 ░░░░░░░░ volno · bez konfliktu ✔            │
│                         │                                                   │
│                         │ Důvod zamítnutí: [____________________________]  │
│                         │             [ Zamítnout ]     [ Schválit ]        │
└─────────────────────────┴───────────────────────────────────────────────────┘
```

Textový návrh; po realizaci FE-20 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

schválení a zamítnutí rezervace s důvodem (viz B-20) · `POST /availability/check` · události `reservation.approved`, `reservation.rejected` · B-02, B-11, B-13, B-20, B-24, FE-20, Q-03 · AI: A-10 (čtení)
