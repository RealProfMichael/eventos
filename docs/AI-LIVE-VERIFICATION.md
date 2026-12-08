# Živé ověření AI backendu

## Nácvik před prezentací — 8. 12. 2026

Na větvi #117 s aktualizovaným základem #113 a masterem po #127 prošly dva
dotazy přes skutečný nakonfigurovaný model, SSE API a vlastní HTTP MCP.
Použil se Node.js 24.22.1 a oddělená PostgreSQL 17 databáze
`eventos_a20_master_20261208_test` s fixture seedem; API a MCP měly dočasné
porty. Klíč zůstal v backendu. Existující lokální konfigurace se nepřepisovala.

- Výpis budov zavolal `list_buildings` a vrátil A, J a S.
- „Najdi v budově J ověřenou volnou místnost pro 50 lidí dne 10. prosince
  2026 od 18:00 do 19:00, čas Europe/Prague. Uveď zdroj a pokrytí rozvrhu.
  Zatím nic nerezervuj.“ zavolalo `resolve_local_time` a `find_available_rooms`.
  Odpověď doporučila J / J1, 150 míst, celý interval 18:00–19:00 a upozornila
  na neověřený rozvrh části místností. Oba streamy skončily `done`, bez `error`.

Jde o čtecí ověření přes API, nikoli nový prohlížečový nácvik ani živé potvrzení
rezervace. Použitá data jsou FIXTURE, ne aktuální dostupnost univerzity.
Při prezentaci ukažte také kartu nástroje se zdrojem a pokrytím. Dostupnost
modelu, dat i termínu znovu ověřte před ukázkou; rezervaci samotným hledáním
nevytvoříte. Pro potvrzovací karty je nutné `AI_DRAFT_PROPOSALS_ENABLED=true`.

## Historické ověření — 30. 10. 2026

Model: `gemini-3.5-flash-lite`, skutečné Gemini API. Lokální PostgreSQL, API
na portu 3000 a vlastní HTTP MCP na portu 3001; Node.js 24.22.2. Klíč je pouze
v ignorovaném backend `.env`. Během zkoušky se nevytvářely rezervace ani eventy.

## Ověřené scénáře

- `Jaké máme budovy?` přes `pnpm ai:chat`: skutečné volání `list_buildings`,
  postupná odpověď s budovami A, J a S, zakončená ID konverzace.
- `Potřebuji ve středu od 13 do 16 místnost pro 50 lidí.`: model si vyžádal
  konkrétní datum, bez volání dostupnosti nad domyšleným termínem.
- `Potřebuji 18. listopadu 2026 od 13:00 do 16:00 místnost pro 50 lidí.
Uveď ověřené pokrytí a zdroj dat.`: `resolve_local_time` vrátil
  `2026-11-18T12:00:00.000Z` až `2026-11-18T15:00:00.000Z`.
  Výsledek `find_available_rooms` se programově porovnal s přímým přihlášeným
  `POST /api/availability/search` pro stejný interval a kapacitu: přesná shoda.
  Oba vracejí 19 odpovídajících místností, 2 s ověřeným pokrytím, 17 neověřených
  a 0 ověřených volných místností. Tato konkrétní prázdná odpověď neobsahuje
  LIVE/FIXTURE; model po zpřesnění promptu uvedl zdroj jako neuvedený.
- API `/api/health`, MCP `/health` a web na portu 5173 odpověděly HTTP 200.

## Nález a omezení

První živé odpovědi u prázdného výsledku domyslely LIVE nebo FIXTURE a jednou
zaměnily zkratku zimního a letního času, přestože nástroj vypočítal správné UTC.
Prompt proto nově zakazuje odhad zdroje a důvodu vyřazení místností a používá
označení Europe/Prague. Výše uvedený časový scénář byl poté zopakován.

Jde o záznam několika skutečných volání, nikoliv záruku správnosti každé budoucí
formulace modelu. Oprávnění, časové převody, coverage a zápisové zákazy musí dál
vynucovat aplikace a její validované nástroje. Tento běh neověřuje celý free tarif,
veškeré kvóty, každou variantu českého zadání ani bezpečnost promptu obecně.

Webový chatovací panel zůstává samostatným úkolem #35. Přijetí #34/#36 nadále
vyžaduje koordinaci závislostí a nezávislé review; tato zkouška Issues neuzavírá.

## Opakování 3. 11. 2026 po přijetí #79

Backend byl aktualizovaný podle přijatého masteru `d04cb8a`, včetně B-12,
živého katalogu a importu rozvrhů. Nové pokusy se skutečným
`gemini-3.5-flash-lite` neprošly celým scénářem: požadavek skončil na interním
20sekundovém limitu; další pokus po úpravě timeoutu vrátil od Google HTTP 503.
Některý běh stihl pouze převod času. **Dnešní úspěšné živé hledání místností
tím doložené není.** Dřívější úspěchy výše zůstávají historickými důkazy.

Provider nyní podporuje nastavitelný `AI_PROVIDER_TIMEOUT_MS`, výchozích 40000,
a stále respektuje celkový `AI_TIMEOUT_MS` (výchozích 60000). Zvýšení dílčího
limitu neprodlouží celkový dotaz a nevyvolá automatické opakování. Timeout/síť
i dočasná nedostupnost modelu mají srozumitelné veřejné zprávy. Unit testy
ověřují deadline providera, přednost zrušení volajícím a absenci retry.

Automatické integrace používají řízený provider a skutečné HTTP MCP/REST/DB.
Ověřují shodu dostupnosti s ručním API, FIXTURE coverage, neověřené místnosti
a prázdné výsledky bez zdroje; nejsou náhradou dnešního úspěchu Google služby.
Po obnově dostupnosti modelu zopakovat oba dotazy v nové konverzaci:

1. Budova J, 50 lidí, 7. 11. 2026 15:00–16:00 Europe/Prague, celá hodina.
   V offline seedu očekávat ověřené FIXTURE možnosti a přiznané neověřené kandidáty.
2. Budova J, 50 lidí, 18. 11. 2026 13:00–16:00 Europe/Prague, celé tři hodiny.
   Porovnat prázdný výsledek s ručním REST; chybějící zdroj se nesmí odhadnout.

Tyto očekávané výsledky platí pro daný offline seed, nikoliv pro aktuální stav UHK.
