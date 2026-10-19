# UC4 – Detail akce a přihlášení účastníka

**Aktér:** Člen (MEMBER); stejně se k akcím mohou přihlašovat i organizátor, správce a admin **Priorita:** vysoká
**Předpoklady:** uživatel je přihlášen; akce je PUBLISHED, v budoucnosti, má otevřené přihlašování a potvrzenou rezervaci; uživatel ji smí vidět.
**Výsledek:** uživatel má přihlášku ve stavu REGISTERED nebo WAITLISTED, případně přihlášku zrušil.

## Hlavní scénář

1. Uživatel otevře `/events` a vidí seznam dostupných akcí (PUBLIC pro všechny přihlášené; INTERNAL jen pokud je účastníkem nebo spravuje).
2. Otevře `/events/:id` a zkontroluje název a organizátora, čas a místnost (pražský čas), popis, zbývající volná místa a stav přihlašování.
3. Klikne na **Přihlásit**. Server zamkne akci, zkontroluje podmínky a vytvoří přihlášku.
4. Při volné kapacitě vznikne **REGISTERED**; při plné kapacitě **WAITLISTED**. UI zobrazí výsledek podle odpovědi serveru, ne podle vlastního odhadu.
5. Pole **Můj stav** ukazuje REGISTERED / WAITLISTED. Opakovaná žádost nevytvoří duplicitu (jedinečnost `(eventId, userId)`).
6. Uživatel může kliknout na **Odhlásit**. Místo se uvolní a **první čekající** (podle času vytvoření a ID) se v téže transakci posune na REGISTERED; vznikne audit a události pro notifikace po commitu.

## Alternativní scénáře / výjimky

- 3a. Přihlašování je zavřené (rezervace je PENDING po přesunu do schvalovaného prostoru, akce zasažená blokací, akce není PUBLISHED, už začala) → tlačítko je neaktivní s důvodem a server žádost odmítne.
- 3b. Dva uživatelé se přihlásí na poslední místo současně → díky zámku akce získá místo jen jeden (REGISTERED), druhý je WAITLISTED.
- 3c. Akce je cizí DRAFT nebo INTERNAL bez oprávnění → server vrátí 403/404 a neprozradí, že akce existuje.
- 5a. Uživatel už přihlášku má → server vrátí stávající stav, nevznikne druhá přihláška.
- 6a. Uživatel se po odhlášení znovu přihlásí → záznam se obnoví s **novým časem vstupu do fronty**, tedy se nevrací na původní pozici.
- 6b. Odhlášení z čekací listiny → jen zrušení přihlášky, bez posunu ostatních.
- \*a. Akce byla zrušena → vlastník, admin a dosavadní účastníci vidí detail jen ke čtení, s výsledkem a upozorněním; přihlásit se nelze.
- \*b. **MEMBER, který není vlastníkem akce,** nevidí seznam účastníků; ten čte vlastník akce (i po snížení své role na MEMBER) a admin. Ostatní uživatel vidí jen vlastní přihlášku.
- \*c. Chyba sítě nebo serveru → viditelný stav chyby, přihláška se neoznačí jako vytvořená, pokud ji server nepotvrdil.

## AI ekvivalent

„Přihlas mě na workshop Úvod do Gitu.“ → `get_event` / `list_events` pro čtení a návrh `register_for_event` jako potvrzovaný `AiAction`; platí stejné podmínky, kapacita i čekací listina jako při ručním přihlášení. Konečný stav oznámí asistent až po potvrzení ([UC7](uc07-ai-asistent.md)).

## Wireframe

```text
┌ /events/42 ────────────────────────────────────────────────────────────────┐
│ Úvod do Gitu                                  Organizátor: O. Nováková      │
├──────────────────────────────────────┬──────────────────────────────────────┤
│ Kdy   St 21. 10. 2026, 13:00–16:00   │ Volná místa:  3 z 45                 │
│ Kde   J2, Budova J                   │ Můj stav:     — nepřihlášen          │
│                                      │                                      │
│ Popis                                │         [ Přihlásit se ]             │
│ Praktický workshop pro začátečníky…  │                                      │
│                                      │ (plno → „Zařadit na čekací listinu“) │
└──────────────────────────────────────┴──────────────────────────────────────┘
Po přihlášení: „Můj stav: REGISTERED“  [ Odhlásit se ]
```

Textový návrh; po realizaci FE-13 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

`GET /events` · `GET /events/:id` · přihlášení a odhlášení z akce (viz B-14) · B-02, B-12, B-14, FE-13, FE-14, Q-02, Q-03 · AI: A-20 (`register_for_event`), A-21
