# Playwright smoke proti skutečnému API (WP-Q-03)

Průběžné ověření v Chromium používá skutečné Nest API, PostgreSQL a fixture seed. MSW je vypnuté, service workery blokované a prohlížeč smí posílat HTTP požadavky jen na testovací web. STAG ani placený LLM nejsou součástí scénáře. Testy nevracejí vlastní mock odpovědi.

## Spuštění

Node 24, pnpm 10.34.6 a vlastní PostgreSQL 17 s právem použít `btree_gist`. Databáze musí končit `_test`; běžná `DATABASE_URL` se nepoužije pro výběr cíle. Seed mění demo data, proto použij samostatnou testovací DB. Postup vytvoření DB je v [infrastruktuře](../../docs/05-infrastructure/README.md#integrační-testy).

```powershell
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
$env:TEST_DATABASE_URL = 'postgresql://eventos:eventos@localhost:55432/eventos_test?schema=public'
pnpm build
pnpm test:e2e
```

V Linux CI instalace prohlížeče používá `pnpm exec playwright install --with-deps chromium`. `pnpm test:e2e` spustí migrace, dvojí seed a API/DB/MCP kontroly, pak přidá Playwright proti témuž API a DB. Scénáře AI běží po prohlížeči. Web se spouští na `127.0.0.1:4173` s `VITE_USE_MOCKS=false` a proxy na dynamický port API. Obsazený port je chyba, existující web se nepřebírá. API, web i prohlížeč se po běhu ukončí, včetně neúspěšných testů. DB zůstane pro diagnostiku.

`pnpm check` zachovává rychlé kontroly bez databáze a prohlížeče. CI navíc spouští `pnpm test:e2e`, tedy i původní integrační sadu. HTML report najdeš v `playwright-report/`; při selhání se uloží trace a screenshot do `test-results/`. CI oba adresáře publikuje jako artifact na sedm dní. Reporty mohou obsahovat testovací tokeny a data, používej pouze testovací účty. Pro zobrazení reportu: `pnpm exec playwright show-report`.

## Co je nyní ověřené

- Anonymní API přístup vrací 401, chybný login zůstane na přihlášení a zobrazí chybu. Správný login obnoví původní `/search`, session přežije reload a odhlášení znovu chrání stránku.
- Organizátor zadá 19. 11. 2026, 18:00–21:00 Praha, 80 účastníků a budovu J. Skutečné API nabídne J1 s ověřeným zdrojem FIXTURE. Výběr znovu zkontroluje konflikty a předá přesný UTC interval a místnost do `/events/new`.
- Původní demo rezervace 18. 11. 2026, 18:00–21:00 zabrání nabídce J1. Termín 2. 2. 2027 mimo fixture pokrytí se nenabídne jako volný ani při prázdném rozvrhu.
- MEMBER vidí veřejnou demo akci v kalendáři načteném z `GET /api/calendar` a kliknutím otevře správnou adresu detailu podle ID akce. Měsíc se určí z času fixovaného jen v prohlížeči.
- MEMBER neotevře vyhledávání/průvodce a skutečné `POST /api/events` vrátí 403.
- ADMIN vyhledá konkrétní účet přes stránkované API a ověří v administraci nastavení schvalování místnosti.

Termíny jsou pevné uvnitř uloženého fixture pokrytí; test se neřídí dnešním datem a netvrdí živou dostupnost univerzity. Každý test má čistý browser context, role se získává loginem přes UI.

## Hranice prohlížečové sady

Chromium ověřuje šest uvedených scénářů. Převody stavů po vytvoření, schvalování, souběžné přihlášky, zachování účasti po přesunu a potvrzení operace AI pokrývají samostatné HTTP testy ve stejném příkazu. Scénář prezentace doplňuje ruční nácvik průchodu více rolemi v prohlížeči. [Scénář prezentace](../../docs/presentation/README.md)
