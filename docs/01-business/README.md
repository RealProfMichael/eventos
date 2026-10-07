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

<!-- TODO(WP-D-01): rozepsat persony (jméno, cíle, frustrace, jak jim EventOS pomůže) -->

| Persona | Role v systému | Hlavní potřeba |
|---|---|---|
| Organizátorka (vyučující, spolek) | ORGANIZER | rychle najít a zarezervovat místnost, spravovat účastníky |
| Správce prostor | SPACE_MANAGER | mít přehled, schvalovat velké sály, řešit výpadky |
| Student | MEMBER | najít zajímavé akce a přihlásit se |
| Administrátor | ADMIN | uživatelé, role, synchronizace STAG |

## Přínosy

<!-- TODO(WP-D-01): kvantifikovat (čas na naplánování akce, počet konfliktů, ...) -->

## Big Picture

<!-- TODO(WP-D-02): kontextový diagram a hlavní toky -->

```mermaid
flowchart LR
    ORG[Organizátor] --> E[EventOS]
    SPR[Správce prostor] --> E
    STU[Student] --> E
    E <-->|budovy, místnosti, rozvrhy| STAG[UHK STAG API]
    E <-->|MCP nástroje| AI[AI asistent / LLM]
    E -->|notifikace| MAIL[E-mail]
```
