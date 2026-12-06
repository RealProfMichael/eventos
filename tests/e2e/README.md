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

Termíny jsou pevné uvnitř uloženého fixture pokrytí; test se neřídí dnešním datem a netvrdí živou dostupnost univerzity. Každý test má čistý browser context, role se získává loginem přes UI.

## Co zbývá k přijetí celého Q-03

Backend akcí, rezervací a přihlášek (B-12/B-13/B-14) je v `master`. Průvodce FE-11 a detail s přihláškou FE-13 zatím čekají na přijetí. Scénáře proto končí předáním termínu do průvodce a otevřením adresy detailu z kalendáře. PR je mezikrok a úplné přijetí Q-03 zůstává otevřené.

Po přijetí příslušných funkcí rozšiř běžící scénář:

1. FE-11 + B-12/B-13: dokončit průvodce přes UI, ověřit skutečné vytvoření a rezervaci přes API; při kolizi nesmí vzniknout částečný zápis. Scénář předání nahraď celou cestou a jeho současné upozornění o chybějícím zápisu odstraň z očekávání.
2. FE-13 + B-14: v novém MEMBER contextu přihlásit účastníka přes UI, ověřit uloženou přihlášku, opakování a oprávnění. Testem vytvořené entity evidovat a uklidit i při selhání.
3. B-20 + schvalovací UI: správce schválí čekající rezervaci, neoprávněný uživatel nesmí; stav ověřit přes skutečné API.
4. A-21 + potvrzovací UI: použít kontrolovaný provider na serveru, ověřit nulový zápis před potvrzením a skutečný zápis až po potvrzení. Nepoužívat placený LLM ani nahrazovat API odpovědi v prohlížeči.

Nejsou zde prázdné přeskočené testy, které by vytvářely dojem dokončených UC. Po rozšíření musí nové kroky běžet v CI a projít na přesném headu PR.
