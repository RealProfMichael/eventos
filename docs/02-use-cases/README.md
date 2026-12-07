# 02 – Use casy (Funkční design)

> Pracovní balíček: **WP-D-03**. Každý UC = jeden soubor `ucXX-nazev.md` podle šablony níže.

Výchozí detail ručního jádra je v [scénářích](core-scenarios.md). Podmínky, role, viditelnost a stavy jsou v [pravidlech systému](../DOMAIN.md). Tabulka uvádí hlavního aktéra. Admin a správce mohou také organizovat vlastní akce podle pravidel.

## Obrazovky funkčního prototypu

Ukázky zachycují skutečný web nad testovacím API a PostgreSQL. Listopadové termíny pocházejí z označených fixture dat a v prohlížeči byl pro zachycení nastaven listopadový den. Administrace obsahuje jen fiktivní účty.

| Use case | Ověřitelný krok                                                                    | Obrazovka                                                            |
| -------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| UC1      | Vyhledání J1 pro 80 lidí v ověřeném tříhodinovém okně                              | [Výsledek hledání](../images/consultation-room-search.png)           |
| UC2      | Přesný termín a prostor z hledání jsou předvyplněné v souhrnu                      | [Průvodce před uložením](../images/consultation-wizard.png)          |
| UC3      | Člen najde potvrzenou akci v kalendáři a přejde na její detail                     | [Kalendář](../images/consultation-calendar.png)                      |
| UC4      | Člen vidí pořadatele, termín, kapacitu a stav vlastní účasti                       | [Detail přihlášeného člena](../images/consultation-event.png)        |
| UC10     | Admin vyhledá jeden účet mezi stovkami a má přístup ke skupinám i správě místností | [Vyhledání fiktivního účtu](../images/consultation-admin-search.png) |

## Přehled případů užití

| #    | Use case                                                                         | Role               | Obrazovka (route)        |
| ---- | -------------------------------------------------------------------------------- | ------------------ | ------------------------ |
| UC1  | [Vyhledání volné místnosti](uc01-vyhledani-mistnosti.md)                         | Organizátor        | `/search`                |
| UC2  | [Vytvoření akce a rezervace (průvodce)](uc02-vytvoreni-akce-a-rezervace.md)      | Organizátor        | `/events/new`            |
| UC3  | [Kalendář akcí a obsazenosti](uc03-kalendar.md)                                  | Všichni            | `/calendar`              |
| UC4  | [Detail akce a přihlášení účastníka](uc04-detail-akce-a-prihlaska.md)            | Člen               | `/events`, `/events/:id` |
| UC5  | [Změna rezervace / výpadek → alternativy](uc05-zmena-rezervace-a-alternativy.md) | Organizátor        | `/events/:id`            |
| UC6  | [Schvalování rezervací](uc06-schvalovani-rezervaci.md)                           | Správce prostor    | `/approvals`             |
| UC7  | [AI asistent](uc07-ai-asistent.md)                                               | Všichni            | panel v layoutu          |
| UC8  | [Historie změn](uc08-historie-zmen.md)                                           | Organizátor, admin | `/audit`, `/events/:id`  |
| UC9  | [Notifikační centrum](uc09-notifikacni-centrum.md)                               | Všichni            | `/notifications`         |
| UC10 | [Administrace (uživatelé, STAG sync, blokace)](uc10-administrace.md)             | Admin, správce     | `/admin`                 |
| UC11 | [Katalog budov a místností](uc11-katalog-mistnosti.md)                           | Všichni            | `/rooms`, `/rooms/:id`   |

Přihlášení, registrace a odhlášení (FE-02, B-01) nejsou samostatný UC. Jsou předpokladem všech scénářů výše.

## Konvence

- Čísla UC se při přidání alternativního scénáře nemění.
- „Dotčené API“ uvádí endpointy, které jsou pojmenované v zadání balíčků (`scripts/work-packages.json`) a v DOMAIN. U ostatních je uveden jen popis (např. „přihlášení a odhlášení z akce, viz B-14“); přesné cesty a tvary jsou závazné v [API](../API.md) a OpenAPI.
- Priority jsou návrh k ověření při konzultaci.
- **Hlavní aktér UC a nabídka v UI není autorizace.** Co vidí navigace, určuje UI; co smí uživatel, určuje API podle role z DB. Např. čtecí `POST /availability/search` a `/check` vyžadují jen přihlášení, zápis akce nebo rezervace vyžaduje organizující roli.
- **Práva vlastníka akce:** čtení (akce, seznam účastníků, historie) nezávisí na aktuální roli, zápis vyžaduje organizující roli. Vlastník po snížení role na MEMBER dál čte, ale needituje.
- **Automatická systémová upozornění** se ukládají ve stejné transakci jako změna. Odeslání e-mailu se řeší po potvrzení transakce. **Vlastní zpráva účastníkům** je samostatná akce.

## Provozní pravidlo pro pilot

Správce nebo admin může rozhodovat žádosti v aktuálním rozsahu aplikace. Vlastní žádost musí schválit jiný správce. Případné rozdělení schvalovatelů podle budov nebo výjimku pro vyučující je potřeba domluvit s provozovatelem.

---

## Šablona UC

```markdown
# UCx – Název

**Aktér:** ... **Priorita:** vysoká / střední
**Předpoklady:** uživatel je přihlášen jako ...
**Výsledek:** ...

## Hlavní scénář

1. Uživatel ...
2. Systém ...

## Alternativní scénáře / výjimky

- 3a. Místnost je obsazená → systém zobrazí konflikt a nabídne alternativy

## AI ekvivalent

„Potřebuji ve středu 13–16 místnost pro 50 lidí“ → nástroje find_available_rooms, create_reservation

## Wireframe

![wireframe](./img/ucx.png)

## Dotčené API / pracovní balíčky

POST /api/availability/search · WP-B-10, WP-FE-10
```
