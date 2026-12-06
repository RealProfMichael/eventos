# Plán projektu EventOS

<!-- GENERATED: scripts/work-packages.json; pnpm plan:generate -->

Tento plán vzniká z jednoho zdroje: `scripts/work-packages.json`. Neupravujte generované soubory ručně. Podrobné zadání každého balíčku je v [BACKLOG.md](BACKLOG.md). `planned` znamená, že balíček dosud není celý hotový; existující základ popisuje README.

Termíny vycházejí z prezentace předmětu, naše interní uzávěrka rozšíření je 25. listopadu. AI zápis ověříme už na kontrolním dni. Tým nemá být rozdělen na šest lidí čekajících na sebe: kontrakty a mocky umožňují souběžný vývoj, `depends` určují podmínky dokončení.

## Fáze 0 – Kostra · 2026-10-11

Tým spustí mock režim, převezme první Issues a pošle malé PR. Ověřit výjimku pro šest členů.

| Balíček                         | Oblast | Výsledek                                                 | Dokončit po                     |
| ------------------------------- | ------ | -------------------------------------------------------- | ------------------------------- |
| [WP-F0-13](BACKLOG.md#wp-f0-13) | ops    | Zpřístupnit existující repo týmu a zavést PR workflow    | —                               |
| [WP-F0-14](BACKLOG.md#wp-f0-14) | ops    | Každý člen: rozběhnout projekt lokálně a poslat první PR | [WP-F0-13](BACKLOG.md#wp-f0-13) |

## Fáze 1 – Design a základy · 2026-10-28

První konzultace: business, UC, architektura a model; živý STAG import a ověřený čtecí LLM/MCP PoC.

| Balíček                         | Oblast | Výsledek                                                            | Dokončit po                                                  |
| ------------------------------- | ------ | ------------------------------------------------------------------- | ------------------------------------------------------------ |
| [WP-D-01](BACKLOG.md#wp-d-01)   | doc    | Business popis problému, cílové skupiny, persony                    | —                                                            |
| [WP-D-02](BACKLOG.md#wp-d-02)   | doc    | Big Picture modulu                                                  | [WP-D-01](BACKLOG.md#wp-d-01)                                |
| [WP-D-03](BACKLOG.md#wp-d-03)   | doc    | ✓ Use casy – seznam a detailní design (scénáře, wireframy)          | [WP-D-01](BACKLOG.md#wp-d-01)                                |
| [WP-D-04](BACKLOG.md#wp-d-04)   | doc    | ✓ Popis architektury (C4) a ADR                                     | —                                                            |
| [WP-D-05](BACKLOG.md#wp-d-05)   | doc    | ✓ Datový model (ERD + popis entit)                                  | —                                                            |
| [WP-D-06](BACKLOG.md#wp-d-06)   | doc    | ✓ Návrh infrastruktury                                              | —                                                            |
| [WP-I-01](BACKLOG.md#wp-i-01)   | int    | ✓ STAG klient (typované volání, retry, limit souběhu, cache)        | —                                                            |
| [WP-I-02](BACKLOG.md#wp-i-02)   | int    | ✓ Import budov a místností ze STAG                                  | [WP-I-01](BACKLOG.md#wp-i-01)                                |
| [WP-I-03](BACKLOG.md#wp-i-03)   | int    | ✓ Import rozvrhů a materializace výskytů (ScheduleOccurrence)       | [WP-I-02](BACKLOG.md#wp-i-02)                                |
| [WP-I-04](BACKLOG.md#wp-i-04)   | int    | Review: Plánovaná synchronizace (cron), ruční spuštění, SyncRun log | [WP-I-02](BACKLOG.md#wp-i-02), [WP-I-03](BACKLOG.md#wp-i-03) |
| [WP-B-01](BACKLOG.md#wp-b-01)   | be     | ✓ Auth rozšíření: registrace, změna hesla                           | —                                                            |
| [WP-B-02](BACKLOG.md#wp-b-02)   | be     | RBAC politiky (vlastník vs. správce vs. admin)                      | —                                                            |
| [WP-B-03](BACKLOG.md#wp-b-03)   | be     | ✓ Katalog API – rozšíření filtrů a detailu                          | —                                                            |
| [WP-B-04](BACKLOG.md#wp-b-04)   | be     | ✓ Obsazenost místnosti v čase                                       | —                                                            |
| [WP-FE-01](BACKLOG.md#wp-fe-01) | fe     | Design systém a layout                                              | —                                                            |
| [WP-FE-02](BACKLOG.md#wp-fe-02) | fe     | ✓ Login, odhlášení, chráněné routy, menu podle role                 | —                                                            |
| [WP-FE-03](BACKLOG.md#wp-fe-03) | fe     | Katalog budov a místností (UC11)                                    | [WP-FE-01](BACKLOG.md#wp-fe-01)                              |
| [WP-FE-04](BACKLOG.md#wp-fe-04) | fe     | Review: Detail místnosti s týdenním rozvrhem (UC11)                 | [WP-B-04](BACKLOG.md#wp-b-04), [WP-B-11](BACKLOG.md#wp-b-11) |
| [WP-A-01](BACKLOG.md#wp-a-01)   | ai     | Výběr LLM provideru a PoC                                           | —                                                            |
| [WP-B-10](BACKLOG.md#wp-b-10)   | be     | Review: Availability engine – vyhledání volných místností           | [WP-B-04](BACKLOG.md#wp-b-04)                                |
| [WP-B-11](BACKLOG.md#wp-b-11)   | be     | Review: Kontrola konfliktů se srozumitelnými důvody                 | [WP-B-04](BACKLOG.md#wp-b-04)                                |
| [WP-FE-10](BACKLOG.md#wp-fe-10) | fe     | Review: Vyhledávání volných místností (UC1)                         | —                                                            |
| [WP-A-22](BACKLOG.md#wp-a-22)   | ai     | ✓ MCP Streamable HTTP s izolací tokenů a návodem                    | —                                                            |
| [WP-Q-01](BACKLOG.md#wp-q-01)   | qa     | Review: Unit testy availability engine a konfliktů                  | [WP-B-10](BACKLOG.md#wp-b-10), [WP-B-11](BACKLOG.md#wp-b-11) |
| [WP-Q-04](BACKLOG.md#wp-q-04)   | qa     | ✓ Demo data a skript ukázkového scénáře                             | —                                                            |

B-10, B-11, FE-10 a Q-01 jsme předsunuli z fáze 2 do fáze 1, aby vznikla rezerva na integraci a opravy. `review` znamená implementováno a čeká na kolegu/CI; `done` až po přijetí PR. Termíny ostatních fází a jejich cíle se nemění. FE-04/FE-10 používají existující UI komponenty a nečekají na celé rozšíření FE-01.

## Fáze 2 – Ruční jádro a první potvrzený AI zápis · 2026-11-04

Kontrolní den: ruční hledání -> akce -> rezervace -> přihláška; AI čte a provede první potvrzený zápis. Souběh a oprávnění jsou testované.

| Balíček                         | Oblast | Výsledek                                                      | Dokončit po                                                                                 |
| ------------------------------- | ------ | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| [WP-B-12](BACKLOG.md#wp-b-12)   | be     | ✓ Akce (events) – CRUD a stavy                                | [WP-B-02](BACKLOG.md#wp-b-02)                                                               |
| [WP-B-13](BACKLOG.md#wp-b-13)   | be     | Review: Rezervace – vytvoření a zrušení s kontrolou konfliktů | [WP-B-11](BACKLOG.md#wp-b-11), [WP-B-12](BACKLOG.md#wp-b-12)                                |
| [WP-B-14](BACKLOG.md#wp-b-14)   | be     | Přihlášky na akce (kapacita, čekací listina)                  | [WP-B-12](BACKLOG.md#wp-b-12), [WP-B-13](BACKLOG.md#wp-b-13)                                |
| [WP-B-15](BACKLOG.md#wp-b-15)   | be     | Kalendářový feed                                              | [WP-B-12](BACKLOG.md#wp-b-12), [WP-B-13](BACKLOG.md#wp-b-13)                                |
| [WP-FE-11](BACKLOG.md#wp-fe-11) | fe     | Průvodce vytvořením akce a rezervace (UC2)                    | [WP-FE-10](BACKLOG.md#wp-fe-10)                                                             |
| [WP-FE-12](BACKLOG.md#wp-fe-12) | fe     | Kalendář (UC3)                                                | [WP-FE-01](BACKLOG.md#wp-fe-01)                                                             |
| [WP-FE-13](BACKLOG.md#wp-fe-13) | fe     | Seznam a detail akce + přihlášení (UC4)                       | [WP-FE-01](BACKLOG.md#wp-fe-01)                                                             |
| [WP-FE-14](BACKLOG.md#wp-fe-14) | fe     | Dashboard „Moje“                                              | [WP-FE-01](BACKLOG.md#wp-fe-01)                                                             |
| [WP-A-10](BACKLOG.md#wp-a-10)   | ai     | MCP čtecí nástroje                                            | [WP-B-10](BACKLOG.md#wp-b-10)                                                               |
| [WP-A-11](BACKLOG.md#wp-a-11)   | ai     | Review: Backend AI modul – agent + MCP klient + streaming     | [WP-A-01](BACKLOG.md#wp-a-01), [WP-A-10](BACKLOG.md#wp-a-10), [WP-A-22](BACKLOG.md#wp-a-22) |
| [WP-A-12](BACKLOG.md#wp-a-12)   | ai     | Review: Chat panel na FE (UC7)                                | [WP-A-11](BACKLOG.md#wp-a-11)                                                               |
| [WP-A-13](BACKLOG.md#wp-a-13)   | ai     | Review: Systémový prompt a práce s časem                      | [WP-A-11](BACKLOG.md#wp-a-11)                                                               |
| [WP-A-20](BACKLOG.md#wp-a-20)   | ai     | MCP návrhy základních zápisových akcí                         | [WP-B-13](BACKLOG.md#wp-b-13), [WP-B-14](BACKLOG.md#wp-b-14), [WP-A-10](BACKLOG.md#wp-a-10) |
| [WP-A-21](BACKLOG.md#wp-a-21)   | ai     | Potvrzování AI akcí (human-in-the-loop)                       | [WP-A-12](BACKLOG.md#wp-a-12), [WP-A-20](BACKLOG.md#wp-a-20)                                |
| [WP-Q-02](BACKLOG.md#wp-q-02)   | qa     | Integrační testy API                                          | [WP-B-13](BACKLOG.md#wp-b-13), [WP-B-14](BACKLOG.md#wp-b-14)                                |
| [WP-Q-03](BACKLOG.md#wp-q-03)   | qa     | E2E testy (Playwright) hlavních UC                            | [WP-FE-11](BACKLOG.md#wp-fe-11)                                                             |

## Fáze 3 – Operativní změny a kompletní AI · 2026-11-25

Výpadek místnosti -> alternativy -> přesun -> upozornění a audit; úplná ruční i AI cesta. Druhá konzultace proběhne před touto uzávěrkou (termín dohodne vedoucí).

| Balíček                         | Oblast | Výsledek                                                 | Dokončit po                                                                                                                |
| ------------------------------- | ------ | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [WP-B-20](BACKLOG.md#wp-b-20)   | be     | Schvalovací workflow rezervací (UC6)                     | [WP-B-13](BACKLOG.md#wp-b-13)                                                                                              |
| [WP-B-21](BACKLOG.md#wp-b-21)   | be     | Změna rezervace + alternativy (UC5)                      | [WP-B-10](BACKLOG.md#wp-b-10), [WP-B-13](BACKLOG.md#wp-b-13)                                                               |
| [WP-B-22](BACKLOG.md#wp-b-22)   | be     | Review: Blokace místností (výpadek) a zasažené rezervace | [WP-B-13](BACKLOG.md#wp-b-13)                                                                                              |
| [WP-B-23](BACKLOG.md#wp-b-23)   | be     | Notifikace – in-app + e-mail do Mailpitu                 | —                                                                                                                          |
| [WP-B-24](BACKLOG.md#wp-b-24)   | be     | Audit – historie změn (USER/AI/SYSTEM)                   | —                                                                                                                          |
| [WP-B-25](BACKLOG.md#wp-b-25)   | be     | Správa uživatelů a rolí (admin API)                      | [WP-B-02](BACKLOG.md#wp-b-02)                                                                                              |
| [WP-FE-20](BACKLOG.md#wp-fe-20) | fe     | Fronta schvalování (UC6)                                 | [WP-B-20](BACKLOG.md#wp-b-20)                                                                                              |
| [WP-FE-21](BACKLOG.md#wp-fe-21) | fe     | Změna rezervace a výběr alternativ (UC5)                 | [WP-B-21](BACKLOG.md#wp-b-21)                                                                                              |
| [WP-FE-22](BACKLOG.md#wp-fe-22) | fe     | Notifikační centrum (UC9)                                | [WP-B-23](BACKLOG.md#wp-b-23)                                                                                              |
| [WP-FE-23](BACKLOG.md#wp-fe-23) | fe     | Historie změn (UC8)                                      | [WP-B-24](BACKLOG.md#wp-b-24)                                                                                              |
| [WP-FE-24](BACKLOG.md#wp-fe-24) | fe     | Administrace (UC10)                                      | [WP-B-22](BACKLOG.md#wp-b-22), [WP-B-25](BACKLOG.md#wp-b-25), [WP-I-04](BACKLOG.md#wp-i-04)                                |
| [WP-A-23](BACKLOG.md#wp-a-23)   | ai     | Operativní AI nástroje a historie                        | [WP-A-21](BACKLOG.md#wp-a-21), [WP-B-21](BACKLOG.md#wp-b-21), [WP-B-23](BACKLOG.md#wp-b-23), [WP-B-24](BACKLOG.md#wp-b-24) |

## Fáze 4 – Kvalita a prezentace · 2026-12-09

Finální odevzdání: alespoň pět vizuálních UC, reprodukovatelné spuštění, kompletní dokumentace a nacvičené demo pro business zadavatele.

| Balíček                         | Oblast | Výsledek                                          | Dokončit po |
| ------------------------------- | ------ | ------------------------------------------------- | ----------- |
| [WP-FE-30](BACKLOG.md#wp-fe-30) | fe     | UI polish, responzivita, přístupnost              | —           |
| [WP-O-01](BACKLOG.md#wp-o-01)   | ops    | Produkční Docker build a spuštění jedním příkazem | —           |
| [WP-D-07](BACKLOG.md#wp-d-07)   | doc    | Prezentace pro business zadavatele + nácvik dema  | —           |
| [WP-D-08](BACKLOG.md#wp-d-08)   | doc    | README, uživatelská příručka, finální dokumentace | —           |

## Přebírání práce

Vyberte otevřené Issue bez assignee, přihlaste se jako řešitel a napište rozsah prvního PR. Pro společné soubory (kontrakty, migrace, router, registrace MCP tools) koordinujte krátké integrační PR. Podmínky přijetí a soubory jsou v backlogu, postup v [CONTRIBUTING](../CONTRIBUTING.md). S/M/L je relativní složitost, nikoli příslib počtu dní.
