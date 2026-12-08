# 05 – Infrastruktura a ověření

Vývojový postup je v [README](../../README.md). Node 24 a pnpm 10.34.6 jsou společné pro Windows i CI. Docker Compose nabízí vývojový profil PostgreSQL/Mailpit/Adminer i kompletní kontejnerový profil `full`; všechny hostitelské porty jsou pouze na localhostu.

| Dokument                           | Obsah                                                            |
| ---------------------------------- | ---------------------------------------------------------------- |
| tento soubor                       | přehled vývojového postupu, konfigurace, integračních testů a CI |
| [environments.md](environments.md) | prostředí, nastavovací skripty a proměnné API, MCP a webu        |
| [docker.md](docker.md)             | image aplikací, služby, porty, svazky a Compose profily          |
| [deployment.md](deployment.md)     | provoz Compose, migrace, návrat a stav volitelného hostingu      |
| [security.md](security.md)         | doložený stav zabezpečení a věci k ověření v kódu                |
| [backup.md](backup.md)             | návrh zálohování a obnovy databáze                               |

## Konfigurace

`setup:mock` nastaví web `.env.local` na mock. `setup:full` nastaví skutečné API a vytvoří chybějící API/MCP `.env`. Vlastní soubory se neposílají do GitHubu. `.env.example` dokumentuje proměnné; dev JWT secret a hesla jsou jen lokální demo. Pro reálné nasazení vytvoř vlastní secret, role a hesla, omez přístupy, připrav TLS a zálohy.

Web používá port 5173, API 3000, DB 5432. Pokud DB port už někdo používá, změň lokální compose port a příslušný `DATABASE_URL`. Nepřipojuj projekt k neznámé databázi. `docker compose down` zastaví služby a zachová volume; `down -v` a `db:reset` mažou data a nejsou běžný onboarding.

Nový kolega aplikuje uložené migrace přes `db:deploy`. `db:migrate` je vývojová tvorba nové migrace. Seed se může opakovat bez duplikace katalogu, rozvrhů či demo akce, ale upravuje demo účty/katalog; nepoužívej ho v produkci ani současně s běžícím plánováním.

## Integrační testy

Testy používají výhradně oddělenou DB, jejíž jméno končí `_test`. Nastav `TEST_DATABASE_URL`; script ignoruje běžnou dev `DATABASE_URL` pro výběr cíle. Testovací DB musí být PostgreSQL 17 s právem použít `btree_gist`. Ve Windows například:

```powershell
docker run --name eventos-integration -e POSTGRES_USER=eventos -e POSTGRES_PASSWORD=eventos -e POSTGRES_DB=eventos_test -p 127.0.0.1:55432:5432 -d postgres:17-alpine
$env:TEST_DATABASE_URL = 'postgresql://eventos:eventos@localhost:55432/eventos_test?schema=public'
pnpm build
pnpm test:integration
docker stop eventos-integration
docker rm eventos-integration
```

Počkej na připravenost DB. Jméno kontejneru musí být volné; nepřepisuj již existující kontejner. API test poslouchá na volném lokálním portu, aplikuje migrace, seeduje dvakrát a ověří stabilní počty dat. Testovací entity uklízí; neprovádí reset jiné DB.

Ověřuje skutečné přihlášení, katalog, pokrytí, syntaktické chyby, zákazy role a okamžitou změnu oprávnění po změně role v DB, OpenAPI smlouvy a závod dvou rezervací. `scripts/availability-integration.mjs` přidává skutečné SQL filtry/řazení, souhrny, všechny zdroje konfliktů, soukromí, autorizované ignorování rezervace a kontrolu pod existujícím transakčním zámkem (Q-01). Plánované služby očekávají 501; test je neprohlašuje za hotové. Q-02/Q-03 rozšíří ověření budoucích zápisů a celé UI cesty.

## CI a provoz

Q-02 rozšiřuje běžné integrace v CI o databázový souběh a rollback, skutečné souběžné rezervace a přihlášky na poslední místo i ochranu cizího DRAFTu. `pnpm test:integration:q02` spustí HTTP scénáře včetně privátního auditu. Na větvi bez B-24 tento příkaz správně selže při čtení historie. Podrobnosti jsou v [návodu Q-02](../../tests/integration/README.md).

Q-04 rozšiřuje integraci o `scripts/demo-integration.mjs`: seed běží s blokovaným HTTP(S)/fetch přes `tests/offline-seed.mjs`, demo termín a dvě alternativy se ověří skutečným API. Dočasná blokace nacvičí výpadek a vždy se uklidí. Test pokrývá i nedostatečnou kapacitu, výuku, neověřené období a zákaz ignorovat cizí rezervaci. Pevné termíny a ruční i budoucí AI postup jsou v [DEMO.md](../DEMO.md); data sdílí seed s testem přes `fixtures/demo/scenario.json`.

GitHub Actions běží při PR i push do `master`, používá uzamčené závislosti a stejný `pnpm check` jako vývojář. PostgreSQL service dovolí ověřit migrace a API bez STAG či LLM klíče. Živé STAG/LLM PoC jsou zvláštní ověření s doloženým výsledkem, nejsou skrytou internetovou závislostí základního CI.

V CI spouští `pnpm test:e2e` integrační sadu a přidává Chromium proti témuž API a DB. Browser scénáře Q-03 běží bez MSW a LLM. Instalace, reporty a navazující kroky tvorby a přihlášení jsou v [návodu E2E](../../tests/e2e/README.md).

Převod dat po prosincové konzultaci se ověřil zvlášť proti databázi z předchozích migrací. Testovací záznamy obsahovaly přečtenou i nepřečtenou zprávu, stav SMTP, český obsah a odlišný text pod dříve sdíleným klíčem. Obnova zkušebního dumpu do nové databáze zachovala stejné počty zpráv a databázovou ochranu rozvrhu rezervací. [Postup záloh](backup.md)

O-01 dodává image API/web/MCP a Compose profil `full`; viz [docker.md](docker.md). Veřejné hostování na Render/Railway ani TLS doména nejsou nakonfigurované. Datum SyncRun, známé pokrytí a chyby importu budou viditelné v admin UI.
