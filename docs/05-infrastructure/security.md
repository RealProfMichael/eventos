# Bezpečnost

Dokument odděluje, **co je v podkladech doloženo**, od toho, co je **doporučení** nebo **k ověření**. Role, viditelnost a pravidla přístupu jsou závazná v [DOMAIN](../DOMAIN.md).

## 1. Co je zabezpečeno dnes

| Oblast             | Stav                                                                                                                              | Zdroj                                  |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Přihlášení         | JWT s podpisem `JWT_SECRET` a platností `JWT_EXPIRES_IN`; production odmítá prázdné, vývojové nebo kratší než 32bajtové tajemství | `main.ts`, Docker entrypoint           |
| Hesla              | ukládá se `passwordHash`; seed vytváří hash přes bcrypt (cena 10)                                                                 | schéma, `seed.ts`                      |
| Role               | čte se z databáze při **každém** požadavku; změna role platí okamžitě i pro starý token                                           | DOMAIN, integrační test                |
| Autorizace         | vynucuje service vrstva, identita organizátora z ověřeného uživatele, ne z těla požadavku                                         | DOMAIN                                 |
| CORS               | povolen jediný origin `WEB_ORIGIN` (výchozí `http://localhost:5173`), `credentials: true`                                         | `main.ts`                              |
| Chyby              | jednotný formát přes globální `HttpErrorFilter`                                                                                   | `main.ts`                              |
| Lokální služby     | PostgreSQL, Mailpit i Adminer jsou dostupné jen z `127.0.0.1`; full API důvěřuje proxy jen z pevné interní adresy webu            | `docker-compose.yml`, `main.ts`, Nginx |
| Tajné hodnoty      | `.env` a `.env.local` jsou v `.gitignore`; `.env.example` bez tajných hodnot                                                      | `.gitignore`                           |
| AI klíč            | pouze v backend `.env`, nikdy v prohlížeči ani u MCP klienta                                                                      | A-01, `.env.example`                   |
| Ukončení procesu   | zapnuté shutdown hooky (`enableShutdownHooks`)                                                                                    | `main.ts`                              |
| Testovací databáze | integrační test odmítne databázi, jejíž název nekončí `_test`                                                                     | `test-api-integration.mjs`             |
| CI                 | používá jen efemérní testovací DB s pevnými údaji; žádná tajemství                                                                | `ci.yml`                               |

Oprávnění ověřuje integrační test: zákazy podle role, okamžitá změna oprávnění po změně role v DB a závod dvou rezervací.

## 2. Rizika vývojového nastavení

Tyto hodnoty jsou v pořádku jen na lokálním počítači:

- uživatel a heslo databáze `eventos/eventos` (i v Adminer),
- `JWT_SECRET=dev-secret-change-me`,
- demo účty ze seedu s heslem **`eventos123`** (admin, správce, organizátor, členové),
- `EVENTOS_EMAIL` a `EVENTOS_PASSWORD` v MCP `.env` (stdio režim jednoho uživatele).

Pokud by se je podařilo dostat do produkce, útočník by znal přihlašovací údaje včetně účtu **admina**. Proto se `db:seed` v produkci nespouští.

## 3. K ověření v kódu

Z `main.ts` a dostupných podkladů **nelze potvrdit** následující opatření. Mohou být řešena jinde (moduly, guardy) nebo chybět; je třeba je ověřit:

- bezpečnostní HTTP hlavičky (např. `helmet`),
- omezení počtu požadavků a pokusů o přihlášení,
- limit velikosti těla požadavku,
- zda je Swagger (`/api/docs`) v produkci chráněný nebo vypnutý (v `main.ts` je zapnutý vždy a bez omezení),
- logování bez hesel a tokenů.

Ověřeno v kódu: API má veřejný `GET /api/health`, viz [deployment.md](deployment.md), sekce 6. Při chybě DB vrací také HTTP 200, takže stav databáze je třeba číst z těla odpovědi.

## 4. Kontrolní seznam před ostrým provozem

- [ ] Nový dlouhý náhodný `JWT_SECRET` a promyšlené `JWT_EXPIRES_IN`.
- [ ] Vlastní databázový uživatel a heslo; databáze není dostupná z internetu.
- [ ] Žádný demo účet ani seed; první admin vytvořen kontrolovaným postupem.
- [ ] HTTPS na veřejné adrese; `WEB_ORIGIN` odpovídá skutečné adrese webu.
- [ ] Mailpit a Adminer nejsou nasazené; e-maily odchází přes skutečnou službu.
- [ ] Swagger vypnutý nebo chráněný.
- [ ] Omezení počtu požadavků a pokusů o přihlášení.
- [ ] MCP v HTTP režimu s Bearer tokeny jednotlivých uživatelů, bez demo přihlášení.
- [ ] Zálohy nastavené a obnova vyzkoušená ([backup.md](backup.md)).
- [ ] Tajné hodnoty ve správci tajemství, ne v gitu ani v image.
- [ ] Závislosti z uzamčeného `pnpm-lock.yaml`.

## 5. Osobní údaje a externí služby

- Model ukládá **e-mail, jméno a hash hesla** uživatelů, jejich přihlášky, notifikace a historii změn (aktér v auditu).
- `AuditLog.actorId` se po smazání uživatele nastaví na null, audit tedy zůstává. Uživatele s akcemi, rezervacemi nebo blokacemi nelze smazat (cizí klíče `RESTRICT`).
- **Poskytovatel LLM** zpracovává dotazy uživatele a výsledky nástrojů, tedy data z EventOS, ke kterým má uživatel přístup. Před ostrým provozem je třeba prověřit podmínky poskytovatele (A-01). AI nemá víc práv než uživatel a zápisy vyžadují potvrzení.
- **STAG** je zdroj dat o prostorách a výuce; EventOS do něj nezapisuje a vlastní rezervace nejsou oficiální rezervací univerzity.
- Záložní soubory databáze obsahují osobní údaje a hashe hesel a nesmí se dostat do gitu (viz [backup.md](backup.md)).

## 6. Doporučení (návrh)

- V `ci.yml` nastavit nejmenší oprávnění tokenu (`permissions: contents: read`), protože workflow jen čte repozitář a nic nepublikuje.
- Pravidelně aktualizovat závislosti (např. Dependabot) a před slučováním spouštět kontrolu zranitelností.
- Rozhodnout o době uchování auditu a notifikací a o postupu při žádosti o výmaz osobních údajů.
