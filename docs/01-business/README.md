# 01 – Business (Funkční design)

> Pracovní balíčky: **WP-D-01** (business popis), **WP-D-02** (Big Picture). Výstup pro 1. konzultaci (28.10.).

## Problém

Kdo na univerzitě pořádá akci (workshop, přednášku hosta, hackathon, schůzku spolku), musí ručně zjistit, která místnost má dostatečnou kapacitu, kdy je volná a co v ní normálně probíhá podle rozvrhu. Informace jsou roztroušené (STAG, e-maily, tabulky), konflikty se odhalí pozdě a každá změna na poslední chvíli znamená začít znovu.

## Řešení

EventOS je chytrý systém pro plánování a operativní správu akcí:

- přehled budov, místností, kapacit a jejich obsazenosti z reálných dat **UHK STAG**,
- vyhledání volné vhodné místnosti, rezervace s **kontrolou konfliktů**,
- akce s **přihlašováním účastníků**, kalendář, schvalování, **historie změn**, notifikace,
- **AI asistent**, který vše umí udělat na pokyn v přirozeném jazyce – a všechno jde i ručně.

## Cílové skupiny a persony

Olga vede studentský workshop. Chce zvolit vhodnou místnost bez procházení desítek rozvrhů a rychle vyřešit změnu. Stanislav odpovídá za provoz prostor; potřebuje frontu rozhodnutí a přehled zasažených akcí při poruše. Standa hledá akce, potřebuje vědět, zda má potvrzené místo nebo čeká. Adéla spravuje přístupy a kontroluje spolehlivost synchronizace.

| Persona                           | Role v systému | Hlavní potřeba                                            |
| --------------------------------- | -------------- | --------------------------------------------------------- |
| Organizátorka (vyučující, spolek) | ORGANIZER      | rychle najít a zarezervovat místnost, spravovat účastníky |
| Správce prostor                   | SPACE_MANAGER  | mít přehled, schvalovat velké sály, řešit výpadky         |
| Student                           | MEMBER         | najít zajímavé akce a přihlásit se                        |
| Administrátor                     | ADMIN          | uživatelé, role, synchronizace STAG                       |

## Přínosy

Navržené cíle, dosud neměřené: naplánovat jednoduchou akci do tří minut, při souběžném pokusu nikdy nepřidělit stejný prostor dvakrát a při výpadku nabídnout ověřenou alternativu se srozumitelným důvodem. Testující kolega změří ruční a AI cestu nad stejným zadáním; rozdíl a případné selhání se uvede v prezentaci. Počty modelů nebo nástrojů nejsou důkaz přínosu.

## Big Picture

Tok dat má dvě oddělené části: STAG je zdroj univerzitních prostor a výuky; EventOS ukládá vlastní akce a přihlášky. AI používá naše nástroje a stejná oprávnění, nepřepisuje univerzitní rozvrh.

```mermaid
flowchart LR
    ORG[Organizátor] --> E[EventOS]
    SPR[Správce prostor] --> E
    STU[Student] --> E
    E <-->|budovy, místnosti, rozvrhy| STAG[UHK STAG API]
    E <-->|MCP nástroje| AI[AI asistent / LLM]
    E -->|notifikace| MAIL[E-mail]
```

WP-D-01/D-02 doplní ověření problému s konkrétním uživatelem, měření a prezentovatelný diagram podle výsledku konzultace. Tento popis je výchozí návrh, nikoli doložený uživatelský výzkum.

## Podrobná specifikace

Podrobný popis problematiky, navrhovaného řešení, person, procesů a kontextového diagramu naleznete v samostatném dokumentu:

- [Funkční design a analýza systému (EventOS)](./01-business-eventos.md)

_Poznámka: Tento soubor slouží jako stručný rozcestník, zatímco odkazovaný dokument obsahuje detailní specifikaci pro balíčky WP-D-01 a WP-D-02._
