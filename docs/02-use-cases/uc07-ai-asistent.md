# UC7 – AI asistent

**Aktér:** všichni přihlášení; rozsah nástrojů se řídí rolí uživatele **Priorita:** vysoká
**Předpoklady:** uživatel je přihlášen; AI běží pod ním a má **stejná oprávnění** jako ruční UI. Provider LLM a prompt viz A-01 a A-13.
**Výsledek:** uživatel dostane odpověď z reálných dat, nebo přesný návrh zásahu, který **sám potvrdí**. Návrh nic nemění a není příslibem dostupnosti.

## Hlavní scénář

1. Uživatel otevře panel asistenta (je součástí layoutu) a napíše požadavek v češtině, např. „Potřebuji ve středu 13–16 místnost pro 50 lidí.“
2. Backend agent volá náš MCP server (stejná oprávnění a REST jako ruční UI). Odpověď se streamuje (SSE) a panel zobrazuje **volané nástroje a výsledky**, např. karty místností.
3. Čtecí dotazy (dostupnost, kolize, akce, rezervace, rozvrh) probíhají **bez potvrzení**. Asistent pracuje s `coverage` a vysvětlí, kdy dostupnost nelze ověřit.
4. Chce-li uživatel změnu (vytvořit akci, rezervovat, zrušit, přihlásit, přesunout, informovat účastníky), asistent vytvoří persistovaný návrh `AiAction`: patří jednomu uživateli, má validovanou operaci a **platí 10 minut**.
5. UI zobrazí **kartu návrhu**: přesný zásah, místnost, **český čas**, upozornění a tlačítka **Potvrdit / Zrušit**.
6. Po **Potvrdit** server znovu ověří: vlastníka návrhu, stav PROPOSED, platnost, **současnou roli**, kapacitu a **aktuální konflikty**.
7. Provedení změny, audit s `actorType=AI` a přechod návrhu do **EXECUTED** proběhnou **atomicky**. Asistent oznámí úspěch až teď.
8. Po **Zrušit** návrh nic nezmění.

## Alternativní scénáře / výjimky

- 1a. Datum nebo čas je nejasný → asistent se doptá, nehádá.
- 2a. Provider nebo MCP neodpovídá (timeout), případně se vyčerpá limit kroků nástrojů → panel ukáže srozumitelnou chybu a nabídne zopakování; nic se nezměnilo.
- 6a. Návrh vypršel (po 10 minutách) → stav **EXPIRED**, žádná změna, asistent nabídne nový návrh.
- 6b. Mezitím vznikl konflikt, kapacita nestačí nebo role už zásah nedovoluje → stav **FAILED**, důvod a nabídka nového řešení.
- 6c. **Dvojí confirm** (dvě karty, dvě záložky, opakované klepnutí) → změna proběhne **jen jednou**; druhý pokus dostane aktuální stav a nic neprovede.
- 6d. Cizí návrh: uživatel B nemůže potvrdit návrh uživatele A.
- \*a. Asistent nikdy nezapisuje přímo do DB ani přes jiný REST endpoint se zvýšenými právy. Žádný tool nesmí potvrzení obejít.
- \*b. **Externí MCP klient** (Streamable HTTP, A-22) má stejné čtecí nástroje a návrhy; potvrzení probíhá v EventOS pro téhož uživatele. Bearer token je izolovaný, bez sdíleného ani demo přihlášení.
- \*c. Typ auditního aktéra `AI` nastavuje **pouze server** při potvrzeném `AiAction`; hlavičku typu `X-Actor-Type` klient nastavit nemůže.

## AI ekvivalent

Tento UC **je** AI ekvivalent ostatních scénářů. Každý z UC1–UC6 a UC8–UC9 má v textu uvedeno, jaké nástroje a potvrzení používá. Přehled:

| Typ                   | Nástroje                                                                                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Čtení (bez potvrzení) | `list_buildings`, `get_room_detail`, `get_room_schedule`, `find_available_rooms`, `check_conflicts`, `list_events`, `get_event`, `list_my_reservations`, `get_history`, `find_alternatives` |
| Návrhy (s potvrzením) | `create_event`, `create_reservation`, `cancel_reservation`, `register_for_event`, `change_reservation`, `notify_attendees`                                                                  |

## Wireframe

```text
┌ Panel asistenta ──────────────────────────────────────────── [×] ──────────┐
│ Vy:  Vytvoř workshop Úvod do Gitu ve středu 13–16 pro 40 lidí.              │
│ ▸ find_available_rooms … hotovo (2 místnosti)                               │
│ AI:  Našel jsem J2 (60 míst), zdroj FIXTURE. Připravil jsem návrh:          │
│ ┌ Návrh akce – platí do 14:25 ──────────────────────────────────────────┐   │
│ │ Vytvořit akci „Úvod do Gitu“ · 40 osob                                │   │
│ │ Místnost J2, St 21. 10. 2026 13:00–16:00 (Europe/Prague)              │   │
│ │ ⚠ Zatím nic nebylo rezervováno.                                       │   │
│ │                          [ Zrušit ]            [ Potvrdit ]           │   │
│ └───────────────────────────────────────────────────────────────────────┘   │
│ [ Napište zprávu…                                              ] [Odeslat]  │
└─────────────────────────────────────────────────────────────────────────────┘
```

Textový návrh; po realizaci A-12 a A-21 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

`POST /ai/actions` (návrhy) · potvrzení návrhu · SSE stream dle `AiStreamEventSchema` · MCP přes Streamable HTTP · A-01, A-10, A-11, A-12, A-13, A-20, A-21, A-22, A-23, B-24, Q-03
