# Živé ověření AI backendu — 30. 10. 2026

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
