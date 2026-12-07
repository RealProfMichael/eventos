# Docker a lokální infrastruktura

Compose nabízí vývojový profil `dev` a profil celého stacku `full`. Produkční image API, webu a MCP se staví z kořene repozitáře; jednotlivé Dockerfile jsou v příslušných adresářích aplikací.

## Vývojová infrastruktura

`pnpm db:up` spustí profil `dev`: PostgreSQL 17, Mailpit a Adminer. Aplikace dál běží lokálně přes pnpm (`pnpm dev` nebo `pnpm dev:full`). Porty infrastruktury jsou svázané pouze s localhostem. `pnpm db:down` zastaví Compose služby a zachová pojmenovaný svazek databáze.

## Celý stack v kontejnerech

V kořeni projektu vytvoř `.env` a nastav alespoň silný `JWT_SECRET`. Pak spusť:

```sh
docker compose --profile full up --build -d
```

Compose spustí PostgreSQL, Mailpit, API, web a MCP HTTP server. API před startem aplikuje verzované migrace přes `prisma migrate deploy`; healthcheck čeká na dostupnou databázi. Seed se automaticky nespouští. Demo data lze vložit jen po vlastním zvážení příkazem `pnpm db:seed` proti databázi.

| Služba     | Adresa na hostiteli         | Poznámka                                                      |
| ---------- | --------------------------- | ------------------------------------------------------------- |
| Web        | <http://localhost:8080>     | Nginx obsluhuje SPA a předává `/api` do API                   |
| API        | <http://localhost:3000/api> | Swagger: `/api/docs`; health: `/api/health`                   |
| MCP        | <http://localhost:3001/mcp> | Streamable HTTP; každý požadavek vyžaduje platný Bearer token |
| PostgreSQL | `localhost:5432`            | Vývojové přihlašovací údaje lze přepsat přes `.env`           |
| Mailpit    | <http://localhost:8025>     | SMTP na portu 1025; e-maily se neposílají ven                 |

Hostitelské porty aplikací jsou také omezeny na localhost. Web používá relativní `/api`, proto mu při běžném Compose provozu není třeba nastavovat veřejnou URL API. MCP se uvnitř sítě připojuje na `http://api:3000/api` a binduje `0.0.0.0`, aby ho ostatní kontejnery dosáhly. `EVENTOS_TOKEN` ani demo přihlašovací údaje se HTTP režimem MCP nepoužívají.

Pro zastavení bez smazání dat použij `docker compose --profile full down`. `docker compose down -v` maže databázový svazek. Při prvním nasazení nebo změně schématu před migrací nejdřív zazálohuj databázi. Pro skutečné produkční nasazení vždy nastav vlastní `JWT_SECRET`, databázové přihlašovací údaje, CORS origin, SMTP a další tajemství; lokální Compose výchozí hodnoty nejsou určeny pro veřejný provoz.

## Diagnostika

- `docker compose --profile full ps` ukáže stav a healthchecky.
- `docker compose --profile full logs -f api` zobrazí start a migrace API.
- `docker compose --profile full logs -f mcp` zobrazí start MCP.
- MCP bez tokenu správně vrátí `401`; token je třeba získat přihlášením přes API. Neplatný token vrátí `401`, nepovolený Origin `403` a nedostupné API `503`.
- Pokud API zůstane nezdravé, zkontroluj `DATABASE_URL`, dostupnost PostgreSQL a log migrací. Aplikace se spouští až po healthchecku databáze.

## Testovací databáze

Integrační testy potřebují samostatnou PostgreSQL 17 s databází končící `_test` a rozšířením `btree_gist`. Testovací databáze není součástí produkčního profilu. Postup je v [README](../../README.md#integrační-testy).
