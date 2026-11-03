# Čtecí AI PoC: místní ukázka a Gemini klíč

**Stav:** lokální experiment A-01 a část A-10, živě ověřený vlastním klíčem 21. 10. 2026. Automatické testy nadále používají řízený model, ale skutečné MCP stdio, REST API a PostgreSQL. Tarif a konkrétní kvóty projektu musí ještě potvrdit vlastník v AI Studio. Není to dokončený chat v aplikaci (A-11/A-12), potvrzování zápisů ani dokončené A-10.

## Živé ověření 21. 10. 2026

`gemini-3.5-flash-lite` úspěšně zavolalo `list_buildings` a pak česky vypsalo skutečné budovy A/J/S. Druhý dotaz hledal v budově J prostor pro 50 lidí dne 18. 11. 2026 mezi 13:00 a 16:00 Praha na 60 minut. Model použil `find_available_rooms`, správně zadal offset `+01:00` a našel J3 (kapacita 60), pro akci 14:50–15:50, ve volném úseku 14:50–16:00. Uvedl zdroj FIXTURE a tři neověřené místnosti. Stejný výsledek byl ověřen ručně v prohlížeči nad stejným API.

Model opravdu obdržel výsledek MCP a vytvořil závěrečnou odpověď; nešlo o řízený testovací provider. API běželo na oddělené místní databázi s fixture daty ve větvi I-04 (#78), MCP/adapter pocházely z tohoto #79. Ověření nepředstavuje přijetí těchto PR, ověření LIVE dostupnosti ani finální HTTP transport. Klíč ani tokeny nejsou součástí záznamu.

## Co ukázka dělá

```mermaid
flowchart LR
  CLI[Dotaz v terminálu] --> Agent[Čtecí smyčka]
  Agent <--> Gemini[Gemini adapter]
  Agent -->|MCP stdio, token uživatele| MCP[Místní MCP proces]
  MCP -->|stejné REST a práva| API[EventOS API]
  API --> DB[(PostgreSQL)]
```

Model vybírá ze šesti čtecích nástrojů: `search_rooms`, `list_buildings`, `get_room_detail`, `get_room_schedule`, `find_available_rooms`, `check_conflicts`. Poslední dva volají existující REST vyhledávání a kontrolu; nevzniká druhá implementace dostupnosti. Výstup obsahuje odpověď a `reads` s argumenty i skutečnými výsledky. `hasToolEvidence=true` znamená úspěšné čtení, nikoli automatickou záruku správnosti textu modelu. `false` například u doplňující otázky není ověřená čtecí ukázka.

Maximálně čtyři odpovědi modelu, osm volání nástrojů, 60 sekund na smyčku, 40 sekund na požadavek modelu (nejvýše zbývající čas smyčky), 15 sekund na MCP požadavek a 2048 výstupních tokenů každého volání modelu. Velké odpovědi se odmítají, neusekávají do zdánlivě platných dat. Chyba nástroje zastaví běh. Automaticky neopakujeme placená volání. Limity tokenů nejsou peněžní rozpočet účtu.

## Jak získat klíč bez zapnutí placeného účtování

1. Otevři [Google AI Studio – API keys](https://aistudio.google.com/api-keys) a přihlas se vlastním Google účtem. Pokud účet/služba vyžaduje potvrzení podmínek, projdi je.
2. Zvol vytvoření API klíče a projekt (nový nebo vlastní existující). Klíč vytvoříš ke konkrétnímu projektu. Rozhraní se může průběžně měnit; oficiální [návod ke klíčům](https://ai.google.dev/gemini-api/docs/api-key) popisuje aktuální postup.
3. Pro první pokus ponech projekt v **Free** tarifu. Nezapínej placené účtování. Pokud jej služba pro tvůj účet vyžaduje nebo model nepovolí, zastav se a napiš vedoucímu; bezplatnost nevynucuj změnou tarifu.
4. Zkontroluj vlastní [kvóty v AI Studio](https://aistudio.google.com/rate-limit). Free není neomezený; kvóty jsou na projekt, závisí na modelu a účtu. [Oficiální limity](https://ai.google.dev/gemini-api/docs/rate-limits).
5. Klíč vlož pouze do lokálního **`apps/api/.env`** v pracovní kopii, ze které spouštíš PoC. Neposílej ho do chatu, PR ani screenshotu. Soubor je ignorovaný Gitem. Nepoužívej frontendovou proměnnou `VITE_*`.

```dotenv
AI_PROVIDER=google
AI_MODEL=gemini-3.5-flash-lite
GOOGLE_GENERATIVE_AI_API_KEY=sem_vloz_vlastni_klic
```

Kandidát `gemini-3.5-flash-lite` má v aktuálním [ceníku](https://ai.google.dev/gemini-api/docs/pricing) Free tarif; placený Standard uvádí $0.30 / milion vstupních a $2.50 / milion výstupních tokenů včetně thinking. Ve Free se data mohou použít ke zlepšování produktů: pro ukázku používej demo účty a veřejný katalog, ne citlivé údaje. Tyto údaje byly ověřeny 21. 10. 2026 a model na našem projektu úspěšně odpověděl. Tarif a konkrétní kvótu zatím potvrzené nemáme; úspěšné volání samo neprokazuje Free tarif. Starý `gemini-2.5-flash` už Google novým projektům [nedoporučuje](https://ai.google.dev/gemini-api/docs/deprecations).

## Spuštění krok za krokem

Nejdřív rozběhni plný režim podle [README](../README.md#plný-režim-api--databáze). Existující `.env` instalační nástroj nepřepisuje: tři AI řádky doplň ručně. API musí být dostupné; před ukázkou proveď build:

```powershell
pnpm build
```

V druhém PowerShell terminálu v kořeni stejného repozitáře získej token **vlastního demo uživatele**. Příklad předpokládá standardní místní API a seedovaného organizátora:

```powershell
$demoLogin = Invoke-RestMethod -Method Post -Uri 'http://localhost:3000/api/auth/login' -ContentType 'application/json' -Body '{"email":"organizator@eventos.local","password":"eventos123"}'
$env:EVENTOS_TOKEN = $demoLogin.accessToken
$env:EVENTOS_API_URL = 'http://localhost:3000/api'
pnpm ai:poc 'Vypiš univerzitní budovy z našeho systému.'
```

Token zůstane v daném terminálu, neukládá se do repozitáře. PoC bez explicitního tokenu odmítne start; nepřihlásí se náhradním účtem. LLM klíč se načítá z backend `.env` a MCP podproces jej nedostane. API adresa je pevná pro celý běh, model ji nemůže změnit.

Druhý dotaz pro standardní fixture seed (historická testovací data, ne příslib aktuálního volna):

```powershell
pnpm ai:poc 'Najdi v budově J místnosti pro 50 lidí dne 18. listopadu 2026 od 13:00 do 16:00 Europe/Prague, na celé tři hodiny. Uveď zdroj rozvrhu i počet neověřených místností.'
```

Očekávané vstupní okno je `2026-11-18T12:00:00Z` až `2026-11-18T15:00:00Z`. Po spuštění ověř v `reads`, co model skutečně zadal. Může správně vrátit žádné volné místnosti nebo neověřená data. **FIXTURE nikdy neprezentuj jako LIVE.** Pro živou ukázku musí správce nejdřív dokončit import z I-01 až I-04; samotný tento PR jej nepřidává. Každé spuštění je nový dotaz, bez paměti minulého rozhovoru.

## Chyby a dokončení ověření

### Oprava chybějícího zdroje — živé ověření 1. 11. 2026

Kolegiální review přesně reprodukovalo chybu původního promptu: u prázdných
`items` model odhadl LIVE, přestože nástroj poskytl pouze souhrn a DB měla jen
FIXTURE rozvrhy. Prompt nyní dovoluje tvrdit LIVE/FIXTURE pouze z explicitního
`coverage.source`; chybějící údaj označí „zdroj není ve výsledku uveden“.
Zdroj se nesmí odvozovat z katalogu, úspěchu API ani počtu `verifiedRooms`.

Po výslovném souhlasu vlastníka proběhla jedna omezená živá CLI zkouška přes
`gemini-3.5-flash-lite`, skutečné MCP stdio, REST a vlastní novou PostgreSQL.
Dotaz: místnost v J pro 50 lidí dne 18. 11. 2026, 13:00–16:00 Europe/Prague,
na celé tři hodiny. Model zadal správný UTC interval 12:00–15:00. Výsledek
nástroje se přesně shodoval s přímým přihlášeným REST:

```json
{
  "items": [],
  "summary": {
    "matchingRooms": 5,
    "verifiedRooms": 2,
    "unverifiedRooms": 3,
    "availableRooms": 0
  }
}
```

SQL doložilo osm FIXTURE rozvrhů a žádný LIVE. Model správně odpověděl, že
nenalezl ověřené volno, uvedl tři neověřené místnosti a výslovně napsal
„Zdroj rozvrhu: zdroj není ve výsledku uveden“. Počty business entit se nezměnily.
Klíč ani uživatelský token se neukládaly do záznamu. Nová automatická integrace
také kontroluje prázdný výsledek bez doplnění zdroje; její provider je řízený.

Jeden živý běh není zárukou všech budoucích formulací ani potvrzením tarifu
nebo kvóty účtu. `hasToolEvidence` znamená přítomnost dohledatelných čtení,
nikoli automatický důkaz správnosti každé věty modelu. Rozhodující zůstávají
validované výsledky nástrojů; po opravě je potřeba nové kolegiální review.

| Kód                                            | Co udělat                                                                                           |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `MISSING_AI_KEY`                               | Doplnit klíč do lokálního backend `.env`.                                                           |
| `INVALID_AI_MODEL` / `UNSUPPORTED_AI_PROVIDER` | Zkontrolovat tři konfigurační řádky.                                                                |
| `MISSING_EVENTOS_TOKEN`                        | Přihlásit demo uživatele a nastavit token v témže terminálu.                                        |
| `AI_QUOTA_EXCEEDED`                            | Zkontrolovat kvóty, později zopakovat; nezapínat kvůli tomu automaticky billing.                    |
| `AI_HTTP_401` / `AI_HTTP_403` / `AI_HTTP_404`  | Ověřit platnost klíče, projekt a přístup k vybranému modelu.                                        |
| `MCP_TOOL_FAILED`                              | Ručně ověřit stejný dotaz v API, token, oprávnění a platnost parametrů. PoC nesmí chybu zamaskovat. |
| `AI_INVALID_RESPONSE`                          | Odpověď modelu byla neplatná, blokovaná nebo nedokončená; není úspěšný výsledek.                    |
| `TOOL_LIMIT` / `TOOL_RESULT_TOO_LARGE`         | Zúžit dotaz; smyčka záměrně nepokračuje neomezeně.                                                  |

Před uzavřením A-01 zapsat do PR: datum, model, Free/placený tarif bez klíče, zkontrolované kvóty, skutečný dotaz, vyvolaný nástroj, shodu s REST, zdroj LIVE/FIXTURE a pozorované omezení. Úspěšný test s řízeným providerem tuto položku nenahrazuje.

## Závislosti a další práce

HTTP MCP z [#70](https://github.com/RealProfMichael/eventos/pull/70) je již přijatý v `master` a je součástí aktualizovaného základu tohoto PoC. CLI PoC nadále používá stdio. Navazující [#85](https://github.com/RealProfMichael/eventos/pull/85) znovu používá provider a čtecí smyčku ve sdíleném `@eventos/ai-core` a přidává backendovou HTTP/SSE cestu, tokeny, souběh a životní cyklus; webový panel je samostatný [#86](https://github.com/RealProfMichael/eventos/pull/86). Tyto drafty vyžadují vlastní integrační ověření a review. Tento PoC jejich přijetí ani dokončení celého A-10 nepředstírá.

`LlmProvider` odděluje model, `ReadTools` propojení MCP a `runReadAssistant` smyčku. Budoucí HTTP adapter využije stejné rozhraní bez přepisování provideru. Práce na A-10 pokračuje nástroji pro akce a vlastní rezervace až po jejich skutečném backendu. A-13 doplní širší testy časových výrazů; tento PoC neřeší kompletní konverzaci. Zápisy A-20/A-21 budou vyžadovat serverové potvrzování; zde je pevně povolené pouze čtení.
