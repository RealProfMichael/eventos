# Backend AI asistenta — WP-A-11 a WP-A-13

Backend přijímá přihlášený `POST /api/ai/chat` a posílá události SSE podle
`AiStreamEventSchema`. Hledá místnosti, ověřuje konflikty a vysvětluje
data. Přijatý základ #112 obsahuje potvrzované koncepty a plánované rezervace
při `AI_DRAFT_PROPOSALS_ENABLED=true`. Chatovací panel
ve webu patří A-12 a je propojený v navazující implementaci [webového chatu](AI-CHAT.md);
backend lze také použít přes příkaz níže. [A-20](AI-ACTIONS.md) přidává
ukládání návrhů přes REST/MCP do stejného `AiDraftActions` jako chat. Confirm/cancel
používají společný tok vlastníka, expirace, role a atomického AI zápisu.
Shared kontrakt rozlišuje potvrditelné CREATE_EVENT/PLAN_RESERVATION/CREATE_RESERVATION od typů,
které lze zatím pouze uložit a jejichž confirm vrací 409 bez doménového zápisu.

## Jak tok funguje

```mermaid
sequenceDiagram
    participant U as Přihlášený klient
    participant A as Nest AI controller/service
    participant G as Gemini adaptér
    participant M as Vlastní HTTP MCP
    participant R as REST a PostgreSQL
    U->>A: POST zpráva + Bearer token
    A->>A: Vlastník konverzace, limity, český čas
    A->>G: Prompt, omezená historie, povolené nástroje
    G-->>A: Požadavek na nástroj
    A->>M: Nástroj + stejný token uživatele
    M->>R: Stejné REST a pravidla jako ruční UI
    R-->>M: Validovaná data a coverage
    M-->>A: Výsledek
    A-->>U: SSE tool
    A->>G: Výsledek nástroje
    G-->>A: Průběžné textové delty
    A-->>U: SSE text, pak done
```

Provider a omezená čtecí smyčka z PoC #79 jsou v interním serverovém balíčku
`packages/ai-core`. Používá je CLI PoC i backend; původní vstupy v `apps/mcp/src/ai`
zůstávají kompatibilními reexporty. Žádný import mezi zdrojovými soubory dvou
`apps/`, žádná druhá implementace dostupnosti. Balíček se neimportuje do webu.

## Skupinové akce v chatu

Na dotaz po akcích konkrétní skupiny ověří server členství nebo roli admina a zobrazí dostupné termíny přímo v chatu. Gemini obdrží potvrzení o zpracování. Názvy neveřejných akcí ani jejich termíny se nepředávají modelu ani v historii konverzace.

Při přípravě konceptu nebo rezervace nové akce může pořadatel zadat název skupiny. Server ověří přístup ke skupině a karta zobrazí omezenou viditelnost. Uložení musí uživatel potvrdit a server platnost oprávnění znovu prověří.

## Spuštění se skutečným modelem

Potřebuješ Node.js 24, pnpm 10.34.6 a běžící Docker Desktop. Z kořene projektu:

```powershell
pnpm install --frozen-lockfile
pnpm setup:full
pnpm db:up
pnpm db:deploy
pnpm db:seed
pnpm build
```

Seed je určený pro lokální demo; nespouštět nad databází s vlastními daty.
Do lokálního `apps/api/.env` doplň:

```dotenv
AI_PROVIDER=google
AI_MODEL=<model dostupný ve tvém projektu AI Studio>
GOOGLE_GENERATIVE_AI_API_KEY=<tvůj lokální klíč>
MCP_URL=http://127.0.0.1:3001/mcp
```

Klíč získáš ve [Google AI Studio](https://aistudio.google.com/apikey). Ověř
dostupný model, tarif a kvóty svého projektu. Klíč patří jen do backend `.env`,
nikoliv do chatu, gitu nebo konfigurace webu. Příklad v repu navazuje na model
PoC, ale nedokládá dostupnost modelu nebo bezplatnou kvótu tvého účtu.

V prvním terminálu spusť `pnpm dev:full`, ve druhém `pnpm mcp:http`.
Po změně klíče nebo modelu restartuj API. Ve třetím terminálu:

```powershell
pnpm ai:chat "Jaké máme budovy?"
pnpm ai:chat "Potřebuji 18. listopadu 2026 mezi 13:00 a 16:00 místnost pro 50 lidí."
pnpm ai:chat --conversation <ID-z-předchozí-odpovědi> "A která má projektor?"
```

Vývojový CLI se přihlašuje jako `organizator@eventos.local` / `eventos123`,
pokud nemá `EVENTOS_TOKEN`. Jiný vývojový účet zvolíš pomocí
`EVENTOS_EMAIL` a `EVENTOS_PASSWORD`. Toto je výslovné lokální chování CLI;
backend chat a MCP HTTP nikdy nepoužijí náhradní nebo demo identitu.
`Ctrl+C` přenos přeruší. Příkaz vypisuje průběžný text, názvy nástrojů a ID
konverzace, nikoliv klíč nebo přihlašovací token.

## Kontrakty a chování

- Tělo: `{ message, conversationId? }`; oříznutá zpráva 1–4000 znaků, ID je UUID.
- 400 neplatné tělo, 401 neplatný token, 404 cizí/neznámá/expirovaná konverzace,
  409 souběžný tah stejné konverzace, 429 naplněná kapacita, 503 chybějící klíč.
  Tyto chyby nastanou před otevřením SSE.
- Po otevření odpovědi HTTP 200 následují `data: <JSON>\n\n` události `text`
  a `tool`. Řízená chyba je `error`, konec právě jedno `done` s ID konverzace.
  Po `done` už nenásleduje další událost. Při odpojení klienta se další události
  neposílají. `done` po `error` neznamená úspěch požadavku.
- Vstupy SDK, JSON a výsledky nástrojů se runtime validují. Chyby nevypisují
  surové odpovědi providera, URL s tajnými údaji ani stack trace.
- Každý dotaz má vlastní modelovou session, MCP klienta a uživatelský token.
  Klíč LLM jde pouze provideru. Přerušení i timeout se předávají do síťových
  volání; klient a stream se uklízejí v `finally`. REST čtení MCP má také timeout.
- Výchozí limity: 60 sekund na dotaz, 4 modelová kola, 8 volání nástrojů,
  40 sekund provider (nejvýše zbývající čas dotazu), 15 sekund MCP, 128 KiB na výsledek nástroje, 256 KiB
  odpověď providera a 512 KiB veřejný výstup. Bez automatických retry.
- Při pomalém klientovi čekání na uvolnění výstupu respektuje také deadline AI
  požadavku. Každé blokované odeslání, včetně závěrečného `error`/`done`, má navíc
  limit 5 sekund; po jeho překročení se přenos ukončí a uvolní se posluchače.
- `AI_TIMEOUT_MS` a `AI_PROVIDER_TIMEOUT_MS` (1000–120000), `AI_MAX_STEPS` (1–8), `AI_MAX_TOOL_CALLS` (1–16)
  a `AI_MAX_CONCURRENT` (1–16) jsou validované při startu. Základní hodnoty jsou
  v `.env.example`. Na uživatele běží nanejvýš jeden dotaz současně.
  Timeout providera lze zvýšit pro pomalejší model, ale neprodlouží celkový limit
  dotazu a nepřidává automatické opakování placeného požadavku. Při vypršení nebo
  nedostupné síti se vrátí srozumitelná chyba bez surových údajů providera.

## Konverzace a čas

Historie je dočasná v paměti jedné instance: expirace po 10 minutách nečinnosti,
maximálně 100 konverzací celkem a 10 na uživatele, 12 úplných párů zpráv a 32 KiB
historie. Restart ji ztratí. ID vlastní server a při každém dotazu ověří vlastníka.
Chybné a přerušené tahy se do historie neukládají; opakuj celý potřebný požadavek.
Historie je kontext, nikoliv nový důkaz dostupnosti. Pro více instancí nebo
historii po restartu je potřeba další návrh perzistence.

Časový kontext vzniká na začátku každého HTTP dotazu. Obsahuje datum, český den,
zítra a aktuální týden v `Europe/Prague`. Lokální čistý nástroj
`resolve_local_time` převádí již upřesněné datum a časy podle [časových pravidel](AI-TIME.md).
Nejde o čtení nebo zápis business dat, proto nepotřebuje REST ani DB. Ostatní
nástroje získávají data výhradně přes HTTP MCP a REST. Neplatný či dvojznačný čas
vede k požadavku na upřesnění, ne k automatickému posunu.

MCP nabízí šest čtecích nástrojů převzatých z PoC: katalog, detail, obsazenost,
dostupnost a konflikty. Vedle nich registruje čtyři [návrhové nástroje A-20](AI-ACTIONS.md).
Backend je filtruje a doplňuje lokální časový nástroj a plánovací nástroje z #112.
Při zapnutých návrzích chat umí `propose_event_draft` a `propose_reservation`;
potvrzovací nástroj modelu dostupný není. Čtyři nové MCP návrhové nástroje
zůstávají pro REST/externí MCP klienty, bez druhého agentového zápisového toku.
Zachovává se LIVE/FIXTURE a neověřené pokrytí. Samotný katalog neprokazuje volno.

Zdroj rozvrhu smí odpověď uvést jen z explicitního `coverage.source` konkrétního
výsledku. Pokud chybí, má uvést „zdroj není ve výsledku uveden“. Zdroj se nesmí
odhadovat z katalogu, úspěchu API, prázdných výsledků ani počtu ověřených místností.
`summary.unverifiedRooms` není volno; prázdné `items` s nulovým `availableRooms`
neprokazují obsazenost všech místností. Tato pravidla jsou společná pro CLI PoC
i HTTP asistenta v `ai-core` a regresní testy běží nad oběma cestami.

## Ověření a hranice dokončení

`pnpm check` zahrnuje unit testy čtecí smyčky, provideru, skutečného SSE parsování
po UTF-8 bajtech, časových hranic, historie, vlastnictví, backpressure a mocku.
Webový mock má vlastní `mocks/ai.ts`, označená testovací data a nevolá živý model.

`pnpm test:integration` s oddělenou PostgreSQL databází končící `_test`
ověřuje řetězec **řízený provider SSE → skutečný backend → skutečný MCP HTTP →
skutečné REST → PostgreSQL**. Testuje shodu s ruční dostupností, coverage,
časový nástroj, konverzaci, dva uživatele, 400/401/404/429/503, zákaz zápisů,
limit kroků, kvótu providera a zrušení rozpracované odpovědi.
Testovací preload přesměruje pouze Google URL v odděleném testovacím procesu;
produkce nemá přepínač na falešného providera. Původní stdio PoC integrace zůstává.
Základní testovací API výslovně vypíná skutečný Gemini klíč z prostředí; vlastní
AI testovací proces používá pouze řízený klíč. Integrace proto nečerpá kvótu
lokálního modelového účtu ani při doplněném `apps/api/.env`.

Tyto automatické testy **neověřují živý Gemini model ani tarif**. Samostatné
[živé ověření z 30. 10. 2026](AI-LIVE-VERIFICATION.md) prošlo pro katalog,
doptání na nejasnou středu, převod českého času a shodu s ručním hledáním.
Záznam uvádí také nález, opravu promptu a meze tohoto ověření. Při opakování
zapisuj pouze výsledek a model, bez klíče. Před přijetím zohledni také přijetí
zbývajících závislostí A-01/A-10/A-22 a nezávislé review. PoC #79 byl 3. 11. 2026
přijatý do masteru jako `d04cb8a`; backend už tento základ obsahuje, včetně
opravy chybějícího zdroje a přijatých integrací B-12/I-02/I-03. Přijetí čtecího
PoC samo neuzavírá celé A-01/A-10 ani navazující zápisové úkoly.

Protokol providera vychází z [oficiálního streamGenerateContent API](https://ai.google.dev/api/generate-content#method:-models.streamgeneratecontent)
a [dokumentace function calling](https://ai.google.dev/gemini-api/docs/function-calling).
Původní PoC běží dál přes `pnpm ai:poc`. Webový panel A-12 a potvrzované zápisy
A-20/A-21/A-23 jsou samostatné úkoly.
