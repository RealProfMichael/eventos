# UC8 – Historie změn

**Aktér:** Organizátor (u svých akcí), admin (u všech) **Priorita:** střední
**Předpoklady:** uživatel je přihlášen. Detailní audit a seznam účastníků čte **vlastník akce nebo admin**, a to bez ohledu na aktuální roli vlastníka (čtení vlastní akce nezávisí na roli, zápis ano). Uživatel, který akci nevlastní, vidí jen vlastní přihlášku.
**Výsledek:** uživatel zjistí, **kdo, kdy a co** změnil, včetně původních a nových hodnot a typu aktéra.

## Hlavní scénář

1. Organizátor otevře `/events/:id` a v sekci **Historie** vidí časovou osu změn akce, rezervace a přihlášek.
2. Každý záznam obsahuje čas (`Europe/Prague`), aktéra s typem **USER / AI / SYSTEM**, druh změny a **původní a nové hodnoty**.
3. Změny provedené asistentem jsou vizuálně odlišené (typ AI). Záznam vznikl při potvrzeném `AiAction`, nikoli při pouhém návrhu.
4. Admin otevře globální `/audit` a filtruje podle entity, akce, typu aktéra a období.
5. Záznam vznikl **ve stejné transakci** jako změna, takže historie nemůže být bez změny ani změna bez historie.

## Alternativní scénáře / výjimky

- 1a. Uživatel žádá historii **cizí** akce → API ji odmítne (403/404) a neprozradí její obsah; součástí ověření je test úniku historie.
- 1b. **MEMBER, který není vlastníkem akce,** vidí jen vlastní přihlášku, ne historii akce ani seznam účastníků.
- 1c. **Odebrání role vlastníkovi:** admin změní roli vlastníka akce z ORGANIZER na MEMBER → vlastník **dál čte** historii a seznam účastníků své akce. **Editace je zakázána** (změna akce a rezervace, správa účastníků, vlastní zpráva účastníkům → 403). Pravidlo platí od dalšího požadavku, i pro stále platný token.
- 2a. Akce nemá žádné záznamy → prázdný stav, ne chyba.
- 3a. Změna selhala a transakce se vrátila (rollback) → **žádný audit nevznikl**, historie neukazuje neúspěšný pokus jako provedený.
- 3b. Pokus klienta vydávat se za AI nebo SYSTEM (hlavička, tělo požadavku) → ignorován; `actorType` nastavuje jen server.
- 4a. Filtry nevrátí nic → prázdný stav s možností filtr zrušit.
- \*a. Zrušená akce zůstává dostupná vlastníkovi, adminovi a dosavadním účastníkům; historie platí pro vlastníka a admina stejně.
- \*b. SYSTEM záznamy (např. posun z čekací listiny, synchronizace) se zobrazují stejně jako ostatní, s typem aktéra SYSTEM.

## AI ekvivalent

„Kdo změnil čas workshopu a kdy?“ → `get_history` (čtení, doplňuje A-23 po implementaci auditu). Asistent smí číst jen historii, kterou uživatel smí číst ručně.

## Wireframe

```text
┌ /events/42 › Historie ─────────────────────────────────────────────────────┐
│ Filtr: [Aktér: vše ▾]  [Období: 30 dní ▾]                                   │
├─────────────────────────────────────────────────────────────────────────────┤
│ 21. 10. 2026 09:14  ● AI        O. Nováková potvrdila návrh                  │
│                     Rezervace: J2 13:00–16:00 → J3 13:00–16:00              │
│ 20. 10. 2026 16:02  ● USER      O. Nováková                                 │
│                     Akce: DRAFT → PUBLISHED                                 │
│ 20. 10. 2026 15:40  ● SYSTEM    Posun z čekací listiny: S. Student          │
│                     WAITLISTED → REGISTERED                                 │
└─────────────────────────────────────────────────────────────────────────────┘
```

Textový návrh; po realizaci FE-23 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

`GET /audit` · `AuditService.record(tx, actor, změna)` · B-24, FE-23, Q-02 (test úniku historie) · AI: A-23 (`get_history`)
