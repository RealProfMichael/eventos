# Audit (WP-B-24)

`GET /api/audit` zachovává sdílený kontrakt: nepovinné filtry `entityType`,
`entityId`, `actorType` (`USER`, `AI`, `SYSTEM`), odpověď `AuditLog[]`.
Záznamy se řadí podle `createdAt` sestupně a při shodě podle ID vzestupně.
Neplatný filtr vrací 400, nepřihlášený požadavek 401.

## Oprávnění

- Admin čte všechny záznamy, včetně neznámých typů a smazaných entit.
- Vlastník akce čte historii své akce, jejích rezervací a přihlášek, i po
  odebrání organizační role.
- Ostatní uživatelé čtou jen historii své vlastní přihlášky.
- Veřejná viditelnost akce, účast, role správce prostorů ani `actorId`
  samy o sobě nezpřístupňují detailní historii cizí akce.
- Neznámé/smazané entity jsou pro neadministrátora nepřístupné.

Vlastnictví a filtry se kontrolují v jednom parametrizovaném SQL dotazu.
Cizí i neexistující entity vracejí prázdný seznam; endpoint neprozrazuje jejich
existenci. Kombinace `entityType` a `entityId` filtruje přesně danou entitu,
nikoli souhrnnou časovou osu všech jejích potomků. Ty lze načíst samostatně.

## Zápis a původ aktéra

`AuditService.record(tx, actor, change)` se musí awaitovat uvnitř zdrojové
Prisma transakce. Akce, rezervace a přihlášky používají tuto společnou službu.
Audit není posluchač EventEmitter; doménové události zůstávají až po commitu.
Chyba auditu vrací zdrojovou změnu zpět, chyba transakce vrací i audit.

REST předává `AuthUser` z JWT guardu; služba určí `USER` a ID přihlášeného
uživatele. `X-Actor-Type` ani pole v request body typ aktéra nemění.
Interní systémový kontext `{ type: 'SYSTEM' }` zapíše nulové `actorId`.

Interní AI kontext `{ type: 'AI', userId, actionId }` je přijímán jen tehdy,
když transakce vidí odpovídající `AiAction` vlastníka ve stavu `EXECUTED`.
Potvrzovací služba A-21 musí před zápisem znovu ověřit vlastníka, oprávnění,
stav a expiraci návrhu i doménové podmínky; změnu, přechod do `EXECUTED`
a audit provést v jedné transakci. Potvrzení návrhu konceptu se řídí těmito pravidly.
Pouhý návrh, chybný vlastník, zrušený nebo neprovedený návrh nevytvoří AI audit.

Typovaný frontend klient je `apps/web/src/lib/audit.ts`. MSW používá stejný
kontrakt a pravidla viditelnosti, společný stav entit a audit jejich úspěšných změn.

## Ověření pro review

- `pnpm check`: lint, formátování, typy, testy a build.
- `TEST_DATABASE_URL=postgresql://…/eventos_test pnpm test:integration`:
  skutečné HTTP a PostgreSQL, únik cizí historie přes přesné i globální filtry,
  vlastní přihláška, admin, vlastník po odebrání role, podvržená hlavička/tělo,
  AI/SYSTEM kontext a společný commit/rollback zdrojové změny a auditu.
- Testy rezervací, akcí a přihlášek nadále ověřují pozdní selhání auditu
  a oddělení doménových událostí od commitu.
- Testy MSW ověřují typovaného klienta, filtry, oprávnění a serverový původ USER.

Stav pracovního balíčku a řešitel se spravují v Issue.
