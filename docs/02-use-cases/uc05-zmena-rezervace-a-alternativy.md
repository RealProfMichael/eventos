# UC5 – Změna rezervace / výpadek → alternativy

**Aktér:** Organizátor (vlastník akce; stejně správce a admin u svých akcí, admin u všech) **Priorita:** vysoká
**Předpoklady:** uživatel je přihlášen s **aktuální** rolí ORGANIZER, SPACE_MANAGER nebo ADMIN **a** je vlastníkem akce (ADMIN smí měnit všechny). Samotné vlastnictví nestačí: role se čte z DB při každém požadavku, takže vlastník, jemuž byla role snížena (např. na MEMBER), ztrácí právo akci měnit hned při dalším požadavku. Akce není CANCELLED ani COMPLETED. Správce prostor **nesmí** měnit cizí akci jen proto, že spravuje prostor.
**Výsledek:** rezervace je přesunuta na nový čas nebo do nové místnosti, nebo zůstává původní rezervace beze změny.

## Hlavní scénář

1. Organizátor otevře `/events/:id`. Buď sám chce změnu, nebo vidí upozornění **„Vyžaduje změnu“** (UI ho odvodí z konfliktu, například po blokaci místnosti; nevzniká nový stav rezervace).
2. Otevře dialog změny a vidí současnou rezervaci a důvod změny.
3. Zadá nový čas či místnost, nebo si nechá nabídnout alternativy (`GET /reservations/:id/alternatives`): **jiná místnost ve stejný čas** a případně **stejná místnost jindy**, každá se zdůvodněním.
4. Zvolí alternativu. UI ukáže **dopad na účastníky**: počet REGISTERED a WAITLISTED, kapacitu nové místnosti, zda vyžaduje schválení.
5. Potvrdí souhrn. UI odešle `PATCH /reservations/:id`.
6. Server sloučí nové hranice s uloženými, ověří celý výsledný interval a znovu provede všechny kontroly (rozvrh, rezervace, blokace, kapacita, ověřené pokrytí) **pod zámky**, přičemž ignoruje vlastní měněnou rezervaci.
7. Změna proběhne v jedné transakci s auditem (původní/nové hodnoty). Po commitu se vyšle událost `reservation.changed` a systém **automaticky** vytvoří upozornění ([UC9](uc09-notifikacni-centrum.md)); příjemce a obsah určí B-23.
8. **Volitelně** může organizátor účastníkům poslat vlastní vysvětlující zprávu. Je to samostatná akce navíc k automatickým upozorněním; nenahrazuje je a není podmínkou jejich vzniku.

## Alternativní scénáře / výjimky

- 3a. Žádná alternativa neexistuje → UI to řekne a nabídne upravit zadání (jiný den, menší kapacita) nebo akci zrušit.
- 4a. Nová místnost je menší než počet již REGISTERED účastníků → změnu server odmítne (`CAPACITY`). Existující účastníci se **potichu nepřesouvají** na čekací listinu; organizátor musí situaci vyřešit výslovně.
- 5a. Přesun do prostoru, který vyžaduje schválení → rezervace se vrací do **PENDING** a **přihlašování se zavře** do rozhodnutí správce ([UC6](uc06-schvalovani-rezervaci.md)).
- 6a. Mezitím někdo obsadí cílový termín → **409** s novými alternativami; **původní rezervace zůstává zachována**.
- 6b. Chybí ověřený rozvrh → `UNVERIFIED_SCHEDULE`, změna se neprovede.
- 7a. Selže zápis nebo audit → rollback celé transakce, žádný audit ani událost nevznikne.
- \*a. **Výpadek (blokace místnosti):** blokace smí překrýt existující rezervaci. Rezervace zůstane dohledatelná, přihlašování zasažené akce se zavře a organizátor dostane upozornění s možností hledat alternativy. Odstranění blokace akci ani registrace samo **neotevře**: organizátor musí ověřit situaci a stav obnovit.
- \*b. Cizí akce (nevlastník, nepříslušná role) → 403.
- \*c. Vlastník, kterému byla role snížena na MEMBER, se pokusí změnit rezervaci → 403, akce i rezervace zůstanou beze změny. Čtení vlastní akce, jejích účastníků a historie mu **zůstává** ([UC8](uc08-historie-zmen.md)); zakázána je jen editace.

## AI ekvivalent

„Učebna J2 je ve středu nedostupná, najdi mi jinou.“ → čtení alternativ (`find_alternatives`) → návrh `change_reservation` → potvrzení uživatele → volitelně samostatný návrh `notify_attendees` s vlastní zprávou → další potvrzení ([UC7](uc07-ai-asistent.md)). Potvrzování se týká jen zápisů z AI. **Automatická systémová upozornění** po commitu vznikají z doménové události bez účasti AI a nevyžadují potvrzení.

## Wireframe

```text
┌ /events/42 › Změna rezervace ──────────────────────────────────────────────┐
│ Současná rezervace:  J2 · St 21. 10. 2026 13:00–16:00                       │
│ Důvod změny:         ⚠ Vyžaduje změnu – blokace J2 (porucha projektoru)     │
├────────────────────────────────────┬────────────────────────────────────────┤
│ Alternativy                        │ Dopad na účastníky                     │
│ (•) J3 · stejný čas · kap. 80      │ Přihlášeno: 38 (REGISTERED)            │
│     bez schválení                  │ Čekající:    5                         │
│ ( ) J2 · Čt 22. 10. 13:00–16:00    │ Kapacita nové místnosti: 80 ✔          │
│ ( ) A4 · stejný čas · kap. 40      │ Přihlašování: zůstane zavřené, dokud   │
│     vyžaduje schválení → PENDING   │ změnu nepotvrdíte                      │
├────────────────────────────────────┴────────────────────────────────────────┤
│                         [ Zrušit ]            [ Potvrdit přesun ]           │
└─────────────────────────────────────────────────────────────────────────────┘
```

Textový návrh; po realizaci FE-21 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

`PATCH /reservations/:id` · `GET /reservations/:id/alternatives` · `POST /availability/check` · `/room-blocks` (vznik výpadku) · události `reservation.changed`, `room.blocked` · B-10, B-11, B-13, B-21, B-22, B-23, B-24, FE-21, FE-04 · AI: A-23 (`find_alternatives`, `change_reservation`, `notify_attendees`)
