# Docker a lokální infrastruktura

Compose nabízí vývojový profil `dev` a profil celého stacku `full`. Produkční image API, webu a MCP se staví z kořene repozitáře; jednotlivé Dockerfile jsou v příslušných adresářích aplikací.

## Vývojová infrastruktura

`pnpm db:up` spustí profil `dev`: PostgreSQL 17, Mailpit a Adminer. Aplikace dál běží lokálně přes pnpm (`pnpm dev` nebo `pnpm dev:full`). Porty infrastruktury jsou svázané pouze s localhostem. `pnpm db:down` zastaví Compose služby a zachová pojmenovaný svazek databáze.

Při přechodu z profilu `dev` na `full` zastav Adminer, protože oba profily používají hostitelský port 8080. Databáze a její volume zůstanou zachované:

```bash
docker compose --profile dev stop adminer
```

## Celý stack v kontejnerech

Před prvním spuštěním vytvoř v kořeni repozitáře soubor `.env` a jednou do něj ulož náhodný `JWT_SECRET` o délce alespoň 32 znaků. Pro vytvoření prvního správce přidej také `ADMIN_BOOTSTRAP_ENABLED=true` a tajný `ADMIN_BOOTSTRAP_TOKEN`; ve výchozím stavu je veřejný bootstrap vypnutý. Ve WSL/Bash můžeš hodnoty vygenerovat a zapsat takto:

```bash
printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)" >> .env
printf 'ADMIN_BOOTSTRAP_TOKEN=%s\n' "$(openssl rand -hex 32)" >> .env
printf 'ADMIN_BOOTSTRAP_ENABLED=true\n' >> .env
```

Soubor `.env` je lokální konfigurace a nesmí se commitovat. Pokud už obsahuje další nastavení, přidej do něj příslušné řádky ručně; nevytvářej druhý řádek se stejným klíčem. Tajemství zůstává stejné i po restartu kontejnerů, takže existující relace zůstávají platné. API odmítne chybějící, krátké i známé vývojové tajemství.

Pak celý stack spusť jedním příkazem:

```bash
docker compose --profile full up --build -d
```

Compose spustí PostgreSQL, Mailpit, API, web a MCP HTTP server. API ověří tajemství před migracemi a následně aplikuje verzované migrace přes `prisma migrate deploy`; healthcheck čeká na dostupnou databázi. Seed se automaticky nespouští. Při otevření webu nad databází bez aktivního admina se zobrazí jednorázový formulář pro vytvoření prvního správce s vlastními údaji; potom se formulář vypne. Demo data lze vložit zvlášť a pouze po vlastním zvážení.

Plánovaná synchronizace STAG je ve full Compose vypnutá. Pokud ji zapneš (`STAG_SYNC_ENABLED=true`), nastav také `STAG_SYNC_BUILDINGS` (čárkou oddělené kódy budov); volitelně uprav `STAG_SYNC_DAYS` (1–60), `STAG_SYNC_ROOM_CODES` a `STAG_SYNC_CRON`. Compose předá všechna tato nastavení API. Chybějící seznam budov nebo neplatný rozsah dní zabrání startu API.

| Služba     | Adresa na hostiteli         | Poznámka                                                                         |
| ---------- | --------------------------- | -------------------------------------------------------------------------------- |
| Web        | <http://localhost:8080>     | Nginx obsluhuje SPA a předává `/api` do API                                      |
| API        | <http://localhost:3000/api> | Swagger: `/api/docs`; health: `/api/health`                                      |
| MCP        | <http://localhost:3001/mcp> | Streamable HTTP; každý požadavek vyžaduje platný Bearer token                    |
| PostgreSQL | `localhost:5432`            | Lokální účet lze změnit přes `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` |
| Mailpit    | <http://localhost:8025>     | SMTP na portu 1025; e-maily se neposílají ven                                    |

Hostitelské porty aplikací jsou také omezeny na localhost. Web používá relativní `/api`, proto mu při běžném Compose provozu není třeba nastavovat veřejnou URL API. MCP se uvnitř sítě připojuje na `http://api:3000/api` a binduje `0.0.0.0`, aby ho ostatní kontejnery dosáhly. `EVENTOS_TOKEN` ani demo přihlašovací údaje se HTTP režimem MCP nepoužívají.

### První administrátor a volitelný demo seed

Po čistém startu otevři <http://localhost:8080>. Pokud je `ADMIN_BOOTSTRAP_ENABLED=true`, databáze ještě neobsahuje žádný účet ADMIN a do formuláře zadáš `ADMIN_BOOTSTRAP_TOKEN`, přihlašovací stránka vytvoří prvního správce. Token obdrží pouze osoba, která spravuje `.env`; samotný přepínač už veřejné založení účtu neumožňuje. Vytvoření je atomické a další bootstrap požadavky API odmítne. Po založení správce odstraň z `.env` `ADMIN_BOOTSTRAP_TOKEN` a nastav `ADMIN_BOOTSTRAP_ENABLED=false`. Potom znovu vytvoř kontejner API, aby načetl nové nastavení:

```bash
docker compose --profile full up -d --force-recreate api
```

Compose hostitelské porty váže pouze na localhost. Ve veřejném nasazení nech bootstrap vypnutý a vytvoř správce privilegovanou provozní cestou.

Demo účty s veřejně známým heslem `eventos123` se do full stacku nepřidávají automaticky. Pokud je chceš jen pro místní ukázku, nastav v PowerShellu hostitelské `DATABASE_URL` odpovídající přihlašovacím údajům a názvu DB z `.env` a spusť z repozitáře:

```powershell
$env:DATABASE_URL = 'postgresql://eventos:eventos@localhost:5432/eventos?schema=public'
corepack pnpm --filter @eventos/api db:seed
```

Uprav URL podle svých hodnot; zvláštní znaky v uživateli nebo hesle musí být v URL percent-encoded. Seed vytváří známé demo účty a používej ho jen v jednorázové místní testovací databázi.

### Databázové přihlašovací údaje a svazek

`POSTGRES_USER`, `POSTGRES_PASSWORD` a `POSTGRES_DB` se použijí zároveň pro inicializaci vestavěného Postgresu i pro výchozí připojení API. API entrypoint sestaví `DATABASE_URL` pomocí URL parseru a zakóduje rezervované znaky, například `#` v hesle. Pokud nastavíš vlastní `DATABASE_URL` přímo (například pro externí DB), zakóduj v ní uživatelské jméno a heslo jako URL komponenty; externí DB musí být dostupná z API kontejneru.

Image PostgreSQL použije `POSTGRES_*` jen při inicializaci **prázdného** datového adresáře. Změna `.env` při existujícím `pgdata` účet, heslo ani databázi uvnitř automaticky nezmění. Použij původní přihlašovací údaje, nebo naplánuj samostatnou změnu databáze se zálohou a ověřenou obnovou. `docker compose down -v` nemaž jako způsob změny hesla: odstranil by data.

Full stack používá Docker síť s pevnou adresou webové proxy `172.31.240.4`; API důvěřuje `X-Forwarded-For` pouze z této adresy. Pokud výchozí podsíť `172.31.240.0/24` koliduje s tvou sítí, nastav v `.env` `DOCKER_NETWORK_BASE` na volný tříčlenný IPv4 prefix (například `172.29.245`); `TRUST_PROXY` se automaticky nastaví na `<prefix>.4`. Nepřepisuj `TRUST_PROXY` na širší rozsah. Nginx přepisuje příchozí `X-Forwarded-For` hodnotou skutečné klientské adresy; přímé spojení na API hlavičce nedůvěřuje.

Pro zastavení bez smazání dat použij `docker compose --profile full down`. `docker compose down -v` maže databázový svazek. Při prvním nasazení nebo změně schématu před migrací nejdřív zazálohuj databázi. Pro skutečné produkční nasazení vždy nastav vlastní `JWT_SECRET`, databázové přihlašovací údaje, CORS origin, SMTP a další tajemství; lokální Compose výchozí hodnoty nejsou určeny pro veřejný provoz.

## Diagnostika

- `docker compose --profile full ps` ukáže stav a healthchecky.
- `docker compose --profile full logs -f api` zobrazí start a migrace API.
- `docker compose --profile full logs -f mcp` zobrazí start MCP.
- MCP bez tokenu správně vrátí `401`; token je třeba získat přihlášením přes API. Neplatný token vrátí `401`, nepovolený Origin `403` a nedostupné API `503`.
- Pokud API zůstane nezdravé, zkontroluj `DATABASE_URL`, dostupnost PostgreSQL a log migrací. Aplikace se spouští až po healthchecku databáze.

## Testovací databáze

Integrační testy potřebují samostatnou PostgreSQL 17 s databází končící `_test` a rozšířením `btree_gist`. Testovací databáze není součástí produkčního profilu. Postup je v [README](../../README.md#integrační-testy).
