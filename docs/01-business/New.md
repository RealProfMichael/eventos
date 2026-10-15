# EventOS – Kontext systému a hlavní datové toky

## 1. Kontext systému

EventOS slouží jako centrální místo pro plánování a správu univerzitních akcí. Komunikuje s informačním systémem UHK STAG, poskytuje funkce různým skupinám uživatelů a umožňuje ovládání podporovaných operací prostřednictvím AI asistenta.

Z hlediska odpovědnosti jsou důležité dvě oddělené oblasti:

- **UHK STAG:** zdroj údajů o univerzitních budovách, místnostech a rozvrzích.
- **EventOS:** správa vlastních akcí, rezervací a přihlášek, včetně historie změn a souvisejících notifikací.

AI asistent využívá nástroje poskytované systémem EventOS. Nemá samostatná oprávnění k obcházení pravidel systému a nepřepisuje univerzitní rozvrh.

## 2. Kontextový diagram

```mermaid
flowchart LR
    ORG[Organizátor]
    SPR[Správce prostor]
    STU[Student]
    ADM[Administrátor]

    E[EventOS]

    STAG[UHK STAG API]
    AI[AI asistent / LLM]
    MAIL[E-mailová služba]

    ORG <-->|Plánování a správa akcí| E
    SPR <-->|Rezervace a schvalování| E
    STU <-->|Vyhledávání akcí a přihlášky| E
    ADM <-->|Uživatelé, role a synchronizace| E

    STAG <-->|Budovy, místnosti a rozvrhy| E
    E <-->|MCP nástroje a výsledky operací| AI
    E -->|Notifikace| MAIL
```

Diagram představuje logický pohled na systém. Neurčuje konkrétní síťovou architekturu ani přesné technické rozhraní jednotlivých integrací.

## 3. Hlavní datové toky

### 3.1 STAG → EventOS

1. EventOS získává z UHK STAG dostupné údaje o budovách, místnostech a rozvrzích.
2. Na základě těchto údajů poskytuje přehled o prostorách a jejich využití.
3. Při vyhledávání místnosti porovnává požadavky organizátora s dostupnými údaji.
4. Pokud se synchronizace nezdaří, systém nesmí neověřená nebo zastaralá data bez upozornění vydávat za aktuální.

Konkrétní interval synchronizace, dostupná pole a postup při výpadku musí být upřesněny podle skutečného API STAG.

### 3.2 Organizátor → EventOS

1. Organizátor zadá požadavky na akci, například její název, termín, požadovanou kapacitu a další potřebné informace.
2. EventOS vyhledá vhodné prostory na základě dostupných dat.
3. Při rezervaci ověří příslušná pravidla a konflikty.
4. Organizátor může akci vytvořit a dále upravovat podle svých oprávnění.
5. Systém spravuje přihlášky účastníků a zaznamenává relevantní změny.

**Očekávané chování při chybě:** pokud je prostor nedostupný nebo rezervace koliduje s jinou rezervací, EventOS operaci odmítne a zobrazí srozumitelné vysvětlení. Pokud je to možné, nabídne alternativní postup.

### 3.3 Student → EventOS

1. Student vyhledá akci podle dostupných informací.
2. Zobrazí si její termín, místo a další podrobnosti.
3. Odešle přihlášku.
4. EventOS zpracuje přihlášku podle pravidel akce a zobrazí aktuální stav.

**Očekávané chování při chybě:** pokud se student nemůže přihlásit, například kvůli dosažené kapacitě nebo nesplněným podmínkám, systém vysvětlí důvod a zobrazí odpovídající stav. Konkrétní pravidla čekací listiny musí být potvrzena v návrhu aplikace.

### 3.4 Správce prostor → EventOS

1. Správce zobrazí přehled rezervací a požadavků vyžadujících rozhodnutí.
2. Vyhodnotí požadavek podle provozních pravidel a svých oprávnění.
3. Provede povolenou akci, například schválení nebo zamítnutí rezervace.
4. Při výpadku prostoru zjistí, které akce mohou být dotčeny, a zahájí jejich řešení.

**Očekávané chování při chybě:** pokud uživatel nemá oprávnění provést požadovanou operaci, EventOS ji odmítne a změnu neprovede.

### 3.5 EventOS → e-mailová služba → uživatel

1. V systému nastane událost, která vyžaduje informování uživatele.
2. EventOS připraví příslušnou notifikaci.
3. Notifikace je předána e-mailové službě.
4. Při chybě odeslání musí být možné rozlišit neúspěšné předání od úspěšného.

Konkrétní seznam notifikací, pravidla opakování a způsob evidence chyb jsou předmětem další specifikace.

### 3.6 Uživatel ↔ AI asistent ↔ EventOS

1. Uživatel zadá požadavek přirozeným jazykem, například na nalezení volné místnosti nebo vytvoření akce.
2. AI asistent vyhodnotí požadavek a podle potřeby využije dostupné nástroje EventOS.
3. EventOS ověří oprávnění, validitu vstupů a příslušná obchodní pravidla.
4. Výsledek operace je předán zpět asistentovi a srozumitelně prezentován uživateli.

AI asistent nesmí obcházet validace ani oprávnění systému. Pokud požadavek není jednoznačný, chybí povinné údaje nebo operaci nelze provést, musí si vyžádat doplnění informací, případně vysvětlit důvod neúspěchu.

## 4. Průřezová pravidla

- **Oprávnění:** každý požadavek musí být vyhodnocen podle identity uživatele a jeho role, a to i při použití AI asistenta.
- **Konzistence rezervací:** souběžné požadavky nesmějí vést k potvrzení konfliktních rezervací téhož prostoru.
- **Oddělení dat:** EventOS spravuje vlastní akce a přihlášky; STAG zůstává zdrojem údajů o výuce.
- **Chybové stavy:** chyby integrace, konflikty a zamítnuté operace musí být pro uživatele srozumitelné a nesmějí být prezentovány jako úspěšné.
- **Historie změn:** relevantní změny akcí a rezervací mají být dohledatelné.
- **Rovnocenné ovládání:** AI asistent je alternativním způsobem ovládání systému, nikoli samostatnou cestou obcházející jeho pravidla.

## 5. Otevřené body pro technickou specifikaci

Před implementací je potřeba upřesnit zejména:

1. Konkrétní API STAG, dostupná data a způsob synchronizace.
2. Pravidla konfliktů, souběžných rezervací a případných schvalovacích procesů.
3. Matrici oprávnění pro organizátora, správce prostor, studenta a administrátora.
4. Konkrétní MCP nástroje dostupné AI asistentovi a jejich vstupní a výstupní kontrakty.
5. Chování při zastaralých datech, výpadku STAG a neúspěšném odeslání notifikací.

Tyto body nejsou v současném README definovány dostatečně podrobně, a proto je nelze považovat za uzavřenou implementační specifikaci.
