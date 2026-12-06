# UC3 – Kalendář akcí a obsazenosti

**Aktér:** všichni přihlášení (MEMBER, ORGANIZER, SPACE_MANAGER, ADMIN) **Priorita:** střední
**Předpoklady:** uživatel je přihlášen. Vidí jen akce, ke kterým má oprávnění.
**Výsledek:** uživatel má přehled akcí a rezervací v týdnu nebo měsíci a může otevřít detail akce.

## Hlavní scénář

1. Uživatel otevře `/calendar`. Výchozí zobrazení je aktuální týden; může přepnout týden ↔ měsíc a listovat.
2. UI načte `GET /calendar?from&to&buildingId&roomId&mine` (hranice období převedené do UTC).
3. Server vrátí pouze **zpřístupněné** položky (`CalendarItem[]`): PUBLIC akce, INTERNAL akce, jichž se uživatel účastní nebo které spravuje, vlastní DRAFT a zrušené akce, které smí uživatel číst.
4. Uživatel zúží výběr filtry **Budova**, **Místnost** a **Moje** (jen vlastní akce a rezervace).
5. Kalendář vizuálně rozliší stav (např. PENDING / CONFIRMED / PUBLISHED / CANCELLED) a čas zobrazí v `Europe/Prague`.
6. Klik na položku otevře detail akce `/events/:id` ([UC4](uc04-detail-akce-a-prihlaska.md)).

## Alternativní scénáře / výjimky

- 2a. Načítání trvá nebo selže → viditelný stav načítání, resp. chyba s možností zopakovat; kalendář se neprezentuje jako prázdný, když data nejsou k dispozici.
- 3a. V období nejsou žádné akce → prázdný stav s vysvětlením, ne prázdná mřížka bez komentáře.
- 4a. Zvolená místnost nepatří do zvolené budovy → UI filtr upraví, nebo nabídne jen platné kombinace.
- 6a. Položka mezitím přestala být přístupná (např. akce se změnila z veřejné, role se změnila) → detail vrátí 403/404 bez úniku údajů a kalendář se obnoví.
- 6b. Zrušená akce zůstává viditelná vlastníkovi, adminovi a dosavadním účastníkům, aby mohli přečíst výsledek.
- \*a. Změna role nebo odhlášení nesmí nechat v cache data předchozího uživatele.
- \*b. Kalendář akcí **není** katalog všech vyučovacích hodin. Rozvrh konkrétní místnosti řeší [UC11](uc11-katalog-mistnosti.md).

## AI ekvivalent

„Co mám tenhle týden?“ / „Jaké akce jsou ve čtvrtek v budově J?“ → `list_events`, `list_my_reservations` (čtení bez potvrzení). `list_my_reservations` odděluje rezervace akcí, které uživatel pořádá, od rezervací, které sám žádal. Asistent odpovídá jen z dat, která uživatel smí číst, a nedostane soukromé poznámky.

## Wireframe

```text
┌ /calendar ─────────────────────────────────────────────────────────────────┐
│ Období [ Týden ▾ ] ◀ 19.–25. 10. 2026 ▶   Budova [Všechny ▾]               │
│ Místnost [Všechny ▾]                        [x] Moje                        │
├──────────┬──────────┬──────────┬──────────┬──────────┬──────────┬──────────┤
│ Po 19.   │ Út 20.   │ St 21.   │ Čt 22.   │ Pá 23.   │ So 24.   │ Ne 25.   │
├──────────┼──────────┼──────────┼──────────┼──────────┼──────────┼──────────┤
│          │          │ 13–16    │          │ 10–12    │          │          │
│          │          │ Úvod do  │          │ Hackathon│          │          │
│          │          │ Gitu [P] │          │ [čeká]   │          │          │
└──────────┴──────────┴──────────┴──────────┴──────────┴──────────┴──────────┘
Legenda: [P] publikováno · [čeká] PENDING · [potvrz.] CONFIRMED · [zruš.] CANCELLED
```

Textový návrh; po realizaci FE-12 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

`GET /calendar?from&to&buildingId&roomId&mine` · `GET /events/:id` · B-12, B-13, B-15, FE-01, FE-12, FE-13 · AI: A-10 (`list_events`, `list_my_reservations`)
