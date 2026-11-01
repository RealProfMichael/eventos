# 02 – Use casy (Funkční design)

> Pracovní balíček: **WP-D-03**. Každý UC = jeden soubor `ucXX-nazev.md` podle šablony níže.

Výchozí detail ručního jádra je v [scénářích](core-scenarios.md). Podmínky, role, viditelnost a stavy jsou závazné v [DOMAIN](../DOMAIN.md). Tabulka uvádí hlavního aktéra; admin a správce mohou také organizovat vlastní akce podle pravidel. Wireframy jsou zatím textové návrhy rozložení obrazovek; po realizaci je nahradí screenshoty funkčních obrazovek, ne obrázky placeholderů.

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
- **Automatická systémová upozornění** vznikají z doménových událostí po commitu; **vlastní zpráva účastníkům** je volitelná samostatná akce.

## Otevřené body k ověření

Doménová pravidla tyto situace výslovně neurčují. UC proto uvádějí navržené chování:

1. **UC6:** co se stane, když schválení selže na konfliktu. Navrženo: schválení se neprovede, žádost zůstane PENDING a správce ji může zamítnout.
2. **UC6:** zda správce rozhoduje o všech prostorech, nebo jen o přiřazených, a zda smí schvalovat rezervaci vlastní akce.
3. **UC10:** zda lze odebrat roli sobě nebo poslednímu adminovi. Navrženo: odmítnout.
4. **UC5:** jak přesně organizátor po odstranění blokace obnoví přihlašování (viz B-12).
5. **UC9:** příjemci automatických upozornění u jednotlivých událostí (např. zda změna rezervace upozorní i účastníky) a zda notifikaci vytváří i posun z čekací listiny; určí B-23.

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
