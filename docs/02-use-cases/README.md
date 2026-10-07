# 02 – Use casy (Funkční design)

> Pracovní balíček: **WP-D-03**. Každý UC = jeden soubor `ucXX-nazev.md` podle šablony níže.

Výchozí detail ručního jádra je v [scénářích](core-scenarios.md). Podmínky, role, viditelnost a stavy jsou závazné v [DOMAIN](../DOMAIN.md). Tabulka uvádí hlavního aktéra; admin a správce mohou také organizovat vlastní akce podle pravidel. Wireframy se při D-03 doplní skutečnými návrhy a následně screenshoty funkčních obrazovek, ne obrázky placeholderů.

| #    | Use case                                     | Role               | Obrazovka (route)        |
| ---- | -------------------------------------------- | ------------------ | ------------------------ |
| UC1  | Vyhledání volné místnosti                    | Organizátor        | `/search`                |
| UC2  | Vytvoření akce a rezervace (průvodce)        | Organizátor        | `/events/new`            |
| UC3  | Kalendář akcí a obsazenosti                  | Všichni            | `/calendar`              |
| UC4  | Detail akce a přihlášení účastníka           | Člen               | `/events`, `/events/:id` |
| UC5  | Změna rezervace / výpadek → alternativy      | Organizátor        | `/events/:id`            |
| UC6  | Schvalování rezervací                        | Správce prostor    | `/approvals`             |
| UC7  | AI asistent                                  | Všichni            | panel v layoutu          |
| UC8  | Historie změn                                | Organizátor, admin | `/audit`, `/events/:id`  |
| UC9  | Notifikační centrum                          | Všichni            | `/notifications`         |
| UC10 | Administrace (uživatelé, STAG sync, blokace) | Admin, správce     | `/admin`                 |
| UC11 | Katalog budov a místností                    | Všichni            | `/rooms`, `/rooms/:id`   |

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
