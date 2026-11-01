# UC2 – Vytvoření akce a rezervace (průvodce)

**Aktér:** Organizátor (stejně i správce prostor a admin pro vlastní akce) **Priorita:** vysoká
**Předpoklady:** uživatel je přihlášen jako ORGANIZER, SPACE_MANAGER nebo ADMIN. Identita organizátora se bere z ověřeného uživatele, nikdy z těla požadavku.
**Výsledek:** existuje akce ve stavu DRAFT s jednou aktivní rezervací ve stavu CONFIRMED (lze publikovat) nebo PENDING (čeká na správce, viz [UC6](uc06-schvalovani-rezervaci.md)).

## Hlavní scénář

1. Uživatel otevře `/events/new` (případně přichází z [UC1](uc01-vyhledani-mistnosti.md) s předvybraným `RoomSelection`).
2. **Krok 1 – Detaily:** vyplní název, popis, viditelnost (PUBLIC / INTERNAL), `expectedAttendees` a volitelně `capacityLimit`. Hodnoty jsou kladné a nesmí převýšit kapacitu místnosti.
3. **Krok 2 – Čas:** zadá datum a od–do v pražském čase. Akce je jednodenní a má jednu místnost; vícedenní ani víceprostorové akce nejsou součástí první implementace.
4. **Krok 3 – Prostor:** vybere místnost z výsledku vyhledávání (UC1) nebo potvrdí předvybranou. UI interval zkontroluje (`POST /availability/check`).
5. **Krok 4 – Souhrn:** UI zobrazí název, pražský čas, místnost, kapacitu, zdroj dat rozvrhu a **stav schválení** (zda rezervace vyžaduje schválení správcem).
6. Uživatel potvrdí. UI zavolá více REST kroků za sebou: vytvoří akci (DRAFT), pak rezervaci. Server při každém kroku znovu ověří aktuální data a oprávnění; UI po cestě popisuje, co se právě děje.
7. Rezervace bez konfliktu vznikne ve stavu **CONFIRMED**, pokud prostor nevyžaduje schválení. Jinak vznikne jako **PENDING**.
8. Je-li CONFIRMED, může organizátor akci **publikovat**. Publikace vyžaduje jednu potvrzenou rezervaci, aktivní místnost, ověřený rozvrh a bezkonfliktní interval.

## Alternativní scénáře / výjimky

- 2a. Počet účastníků nebo limit převyšuje kapacitu místnosti (`CAPACITY`) → server odmítne a UI ukáže důvod u pole. Pokud `capacityLimit` chybí, pro přihlášky platí `expectedAttendees`.
- 4a. Místnost nemá ověřený rozvrh pro celý interval → `UNVERIFIED_SCHEDULE` se srozumitelným důvodem; místnost nelze zvolit jako volnou.
- 6a. **Závod o místnost:** mezi výběrem a zápisem ji obsadí někdo jiný → server vrátí **409**, UI zobrazí nové alternativy a **zachová vyplněný formulář** (viz [UC5](uc05-zmena-rezervace-a-alternativy.md)).
- 6b. Akce se vytvoří, ale rezervace selže → UI ponechá **opravitelný draft**, vysvětlí situaci a nabídne zopakování kroku Prostor. Nevzniká „sirotčí“ rezervace bez akce.
- 7a. Rezervace je PENDING → souhrn říká „čeká na rozhodnutí správce“, publikace není dostupná. PENDING nevyprší automaticky; správce ji musí rozhodnout, organizátor ji může **stáhnout**.
- 7b. Správce rezervaci zamítne → místnost se uvolní, historie zůstává; organizátor dostane důvod a může zvolit jiný prostor.
- 8a. Publikace nesplňuje podmínky (rezervace není CONFIRMED, interval mezitím koliduje, rozvrh přestal být ověřený) → akce zůstane DRAFT a systém uvede konkrétní důvod.
- 8b. Viditelnost INTERNAL: po publikaci se akce **nezařadí do obecného seznamu**; vidí ji organizátor, správce/admin a existující účastníci.
- \*a. Neplatný interval (konec před začátkem) → chyba validace. Čas v API je UTC, v UI pražský.
- \*b. Uživatel bez role organizátora (MEMBER) → 403; UI položku nenabízí.

## AI ekvivalent

„Vytvoř workshop Úvod do Gitu ve středu 13–16 pro 40 lidí.“ → `find_available_rooms` → návrhy `create_event` a `create_reservation`.

Asistent vytvoří persistovaný `AiAction`, který patří jednomu uživateli, vyprší za 10 minut a **nic nerezervuje**. UI ukáže přesný zásah (místnost, český čas, upozornění). Úspěch se oznámí až po potvrzení ([UC7](uc07-ai-asistent.md)). Ruční cesta zůstává plnohodnotná.

## Wireframe

```text
┌ /events/new ───────────────────────────────────────────────────────────────┐
│  (1) Detaily ── (2) Čas ── (3) Prostor ── [4] Souhrn                       │
├─────────────────────────────────────────────────────────────────────────────┤
│  Název         Úvod do Gitu                                                 │
│  Viditelnost   PUBLIC            Očekávaný počet: 40   Limit: 45            │
│  Kdy           St 21. 10. 2026, 13:00–16:00 (Europe/Prague)                 │
│  Kde           J2, Budova J · kapacita 60 · zdroj FIXTURE                   │
│  Schválení     Nevyžaduje se → rezervace bude CONFIRMED                     │
│                (jinak: PENDING – čeká na správce prostor)                   │
│  ⚠ Pokud místnost mezitím někdo obsadí, nabídneme alternativy.              │
│                                                                             │
│               [ Zpět ]                      [ Vytvořit akci a rezervaci ]   │
└─────────────────────────────────────────────────────────────────────────────┘
```

Textový návrh; po realizaci FE-11 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

`POST /events` · `PATCH /events/:id` · publikace akce (`publish`, viz B-12) · vytvoření/zrušení rezervace (B-13) · `POST /availability/check` · B-02, B-11, B-12, B-13, FE-11, FE-10, Q-02, Q-03 · AI: A-20, A-21
