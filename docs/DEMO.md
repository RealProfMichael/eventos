# Demo a důkazy kvality (WP-Q-04)

Tento balíček připravuje offline data a opakovatelný scénář. Fungují přihlášení, hledání, obsazenost a kontrola konfliktů přes skutečné API a UI. Přijaté jsou také API akcí (B-12), vytvoření a rušení rezervací (B-13), admin synchronizace STAG (I-04) a čtecí AI chat. Webový průvodce, přihlášky účastníků, hlášení výpadků, notifikace a potvrzené AI zápisy mají navazující balíčky. Níže rozlišujeme dostupné funkce a scénáře pro další vývoj. HTTP 501 ani frontendový mock neprezentujte jako úspěšný zápis.

## Příprava bez STAG a LLM

Použijte Node 24, pnpm 10.34.6, nainstalované závislosti a lokální PostgreSQL 17. První instalace závislostí či stažení Docker image vyžaduje síť; samotný fixture seed nikoli. Pro skutečné demo nastavte web na `VITE_USE_MOCKS=false` podle [README](../README.md), spusťte DB a poté:

```sh
pnpm db:deploy
pnpm db:seed
pnpm db:seed
pnpm dev:full
```

Druhý seed zachová počty dat. Seed ověřuje původní termín i obě alternativy skutečným availability enginem: celé pokrytí, kapacitu, aktivitu místnosti, výuku, aktivní rezervace a blokace. Existující demo rezervaci ignoruje pouze pod oprávněním jejího organizátora. Změněná či kolidující demo data způsobí chybu, ne tichý úspěch; demo proto provozujte v samostatné lokální DB. Seed nepoužívejte současně s plánováním.

Výsledek: 315 místností, 382 rozvrhových položek, materializované výskyty pro osm místností, publikovaný Hackathon FIM 2026 s jednou potvrzenou rezervací a jednou přihláškou. Rozvrhové pokrytí je `[2026-09-01T00:00:00Z, 2027-02-01T00:00:00Z)`, zdroj **FIXTURE**, snapshot STAG z 6. 10. 2026. Zdroj čísel a termínů je [scenario.json](../fixtures/demo/scenario.json), který čte seed i integrační test.

| Role                 | E-mail                    | Heslo      |
| -------------------- | ------------------------- | ---------- |
| Organizátor          | organizator@eventos.local | eventos123 |
| Správce prostor      | spravce@eventos.local     | eventos123 |
| Člen, již přihlášený | student@eventos.local     | eventos123 |
| Druhý člen           | student2@eventos.local    | eventos123 |
| Admin                | admin@eventos.local       | eventos123 |

## Pevné termíny

Všechny místní časy jsou Europe/Prague (v listopadu UTC+1). Akce očekává 80 osob, limit registrací je 100; J1 má 150 míst a vyžaduje schválení. Seed reprezentuje už schválenou rezervaci, nikoli automatické schválení budoucích zápisů.

| Situace            | Místnost | Datum a čas Praha         | UTC interval                                    | Očekávání                                      |
| ------------------ | -------- | ------------------------- | ----------------------------------------------- | ---------------------------------------------- |
| Původní akce       | J1       | 18. 11. 2026, 18:00–21:00 | `2026-11-18T17:00:00Z` – `2026-11-18T20:00:00Z` | Bez výuky; blokuje vlastní potvrzená rezervace |
| Připravený výpadek | J1       | 18. 11. 2026, 17:30–21:00 | `2026-11-18T16:30:00Z` – `2026-11-18T20:00:00Z` | Porucha projektoru zasáhne původní akci        |
| Alternativa A      | J1       | 19. 11. 2026, 18:00–21:00 | `2026-11-19T17:00:00Z` – `2026-11-19T20:00:00Z` | Ověřeno, bez konfliktu pro 80 osob             |
| Alternativa B      | J1       | 20. 11. 2026, 18:30–21:30 | `2026-11-20T17:30:00Z` – `2026-11-20T20:30:00Z` | Ověřeno, bez konfliktu pro 80 osob             |
| Zamítnutá náhrada  | J3       | 18. 11. 2026, 18:00–21:00 | Stejný interval jako původní akce               | `CAPACITY`: jen 60 míst pro 80 osob            |
| Kolize s výukou    | J1       | 18. 11. 2026, 14:00–15:00 | `2026-11-18T13:00:00Z` – `2026-11-18T14:00:00Z` | `SCHEDULE`                                     |
| Mimo pokrytí       | J1       | 2. 2. 2027, 18:00–21:00   | `2027-02-02T17:00:00Z` – `2027-02-02T20:00:00Z` | `UNVERIFIED_SCHEDULE`                          |

Pro 80 osob není ve stejném čase jiná dostatečně velká místnost s fixture pokrytím. Alternativy proto mění den. Nenabízejte neověřené místnosti jako volné a nesnižujte počet účastníků, aby náhrada zdánlivě vyhověla. V pátek výuka v J1 končí v 18:10 Praha, proto alternativa B začíná až v 18:30.

## Ruční cesta dostupná nyní

1. Přihlaste se organizátorem přes UI nebo `POST /api/auth/login`. V katalogu najděte budovu J, místnost J1. Její `id` zkopírujte z `GET /api/rooms?buildingCode=J`; ID nejsou pevná. Swagger je na `/api/docs`.
2. V detailu ukažte den 18. 11. 2026. `GET /api/rooms/{id}/occupancy?from=2026-11-18T00:00:00Z&to=2026-11-19T00:00:00Z` vrací výuku i rezervaci a `coverage.verified=true`, `source=FIXTURE`.
3. Přes Swagger zavolejte `POST /api/availability/check` s následujícím tělem (doplňte skutečné ID J1). Očekávejte HTTP 200, `ok=false`, konflikt `RESERVATION`. HTTP 200 zde znamená úspěšné vyhodnocení, nikoli volnou místnost.

```json
{
  "roomId": "<id J1>",
  "startsAt": "2026-11-18T17:00:00Z",
  "endsAt": "2026-11-18T20:00:00Z",
  "expectedAttendees": 80
}
```

4. V hledání zadejte 80 osob, budovu J a alternativu A přesně 19. 11. 2026, 18:00–21:00. API ekvivalent je `POST /api/availability/search`:

```json
{
  "minCapacity": 80,
  "buildingCodes": ["J"],
  "windowStart": "2026-11-19T17:00:00Z",
  "windowEnd": "2026-11-19T20:00:00Z"
}
```

5. Výsledek obsahuje J1, celé volné okno a ověřený zdroj FIXTURE. Stejně ověřte alternativu B. Přímý `/availability/check` pro obě vrátí `ok=true`. Výběr v nynějším UI předá termín průvodci FE-11, jehož dokončení ještě čeká. Vytvoření akce a rezervace přes skutečné API je přijaté; samostatný ověřovací postup je v [RESERVATIONS](RESERVATIONS.md). Výběr termínu sám zápis neprovádí.
6. Ukažte negativní příklady z tabulky: J3 vrátí `CAPACITY`, výukový čas `SCHEDULE`, únorový čas `UNVERIFIED_SCHEDULE`. U místnosti bez fixture rozvrhu je `coverage.verified=false` i při prázdných `items`.
7. Bez tokenu `/availability/check` vrátí 401. Člen při `POST /api/events` s `{ "title": "Zakázaná akce", "expectedAttendees": 80 }` dostane 403; oprávněný organizátor může vytvořit koncept (201). Zápis zkoušejte jen ve vlastní testovací DB, nikoli jako součást pouhé kontroly dostupnosti. Organizátorova možnost ignorovat vlastní rezervaci při přesunu nedává toto právo členovi: s jejím `ignoreReservationId` dostane člen 404. Seznam `/reservations` už vrací skutečné vlastní záznamy, admin vidí všechny; soukromí a oprávnění ověřuje integrace.

## Nácvik výpadku a pozdější ruční přesun

Výpadek není součástí běžného seedu: základní akce musí zůstat nekolidující. `scripts/demo-integration.mjs` dočasně vloží blokaci podle `scenario.json` do testovací DB, přes skutečné HTTP ověří `BLOCK`, obě alternativy a zamítnutí J3, pak blokaci odstraní i při selhání. Nácvik tak nemění běžnou demo DB ani nepředstírá funkční endpoint pro zápis blokace.

Po dokončení B-22 správce nahlásí poruchu projektoru v intervalu z tabulky přes `POST /api/room-blocks`. B-23 upozorní organizátora; B-21 nabídne alternativy a umožní přesun na A nebo B. Organizátor znovu ověří dostupnost s ignorováním vlastní původní rezervace. J1 vyžaduje schválení podle B-20; potvrzený stav neobcházejte přímým DB zápisem. Po dokončení přesunu účastníci dostanou nový termín a historie B-24 spojí původní termín, poruchu, nový termín a aktéra. Do té doby jsou tyto kroky scénářem pro navazující balíčky.

## AI cesta a záložní postup

Přijatý webový chat A-11/A-12 a lokální PoC už vyhledávají přes MCP. Dostupné nástroje jsou `list_buildings`, `search_rooms`, `get_room_detail`, `get_room_schedule`, `find_available_rooms` a `resolve_local_time`. Ruční alternativě A odpovídá zadání: „Najdi v budově J místnost pro 80 lidí dne 19. listopadu 2026 od 18:00 do 21:00, čas Europe/Prague. Uveď zdroj a pokrytí rozvrhu.“ Jeho očekávaný nástrojový vstup odpovídá ručnímu `/availability/search` výše; nejde o nový doložený živý běh tohoto konkrétního zadání. AI nesmí zaměnit FIXTURE za LIVE a současné nástroje nic nezapisují. Další části A-10 zůstávají otevřené.

Postup chatu je v [AI-CHAT](AI-CHAT.md). Skutečné živé Gemini bylo 3. 11. ověřeno pro J/50 lidí dne 7. 11. 15–16 (J3/60 a J1/150) a 18. 11. 13–16, celé tři hodiny (žádná ověřená volná). Oba výsledky odpovídaly ručnímu REST nad izolovanými FIXTURE daty. [Důkaz](https://github.com/RealProfMichael/eventos/pull/86#issuecomment-6607724771) nenahrazuje nácvik celého týmu ani nezaručuje dostupnost modelu při dalším pokusu.

Po dokončení A-20/A-21/A-23 zadejte: „Kvůli poruše projektoru přesuň Hackathon FIM 2026 z 18. listopadu na 19. listopadu 2026, 18:00–21:00 v J1 a informuj účastníky.“ Uživatel musí nejprve vidět návrh s původním a novým termínem. Před potvrzením nesmí vzniknout zápis; potvrzení znovu zkontroluje aktuální oprávnění i konflikty a audit označí aktéra AI. Zamítnutí návrhu nic nemění.

Při výpadku LLM pokračujte ručně stejnými filtry a termíny. Při obsazení alternativy mezi návrhem a potvrzením zápis selže a nabídne nové hledání (například B), žádný tichý přesun. Při nedostupném STAG použijte předem připravenou samostatnou fixture DB a viditelně přiznejte FIXTURE. Seed nepouštějte jako automatický fallback do LIVE DB.

## LIVE versus FIXTURE

Ruční fixture demo je plně offline vůči STAG/LLM, ale nepotvrzuje skutečnou současnou dostupnost univerzity. Živý Gemini nad fixture daty vyžaduje spojení s poskytovatelem modelu; sám nemění původ rozvrhů. I-03 je přijaté, skutečná LIVE dostupnost však vyžaduje úspěšný import pro konkrétní místnost a celý interval, `source=LIVE` a stáří synchronizace nejvýše 24 hodin. Datum importu a pokrytí ukažte vedle výsledku. Názvem ani ruční změnou příznaku nelze fixture povýšit na LIVE. V LIVE režimu znovu vyhledejte všechny termíny; pevné alternativy z této dokumentace platí jen pro uložený snapshot.

## Ověření a podklady pro PR

```sh
pnpm check
pnpm test:integration
```

Integrační test potřebuje oddělenou PostgreSQL DB končící `_test`, viz [postup](05-infrastructure/README.md#integrační-testy). Spustí seed dvakrát s blokovaným HTTP(S)/fetch, porovná počty dat a provede výše popsané HTTP kontroly včetně dočasného výpadku a oprávnění. Dále ověřuje skutečné API, OpenAPI, DB souběh a čtyři MCP nástroje. Veřejný API kontrakt, mock ani klient se tímto balíčkem nemění.

Do PR uveďte verzi Node, příkazy a výsledky, ověřený FIXTURE scénář včetně `CAPACITY`, `SCHEDULE`, `BLOCK`, neověřeného pokrytí a zákazu cizího ignorování rezervace. Připojte zelené CI; implementaci navazujících zápisů a AI nedeklarujte jako součást Q-04. K prezentaci doplňte přehled realizovaných UC, záznamy konzultací a pro LIVE i datum skutečného importu.
