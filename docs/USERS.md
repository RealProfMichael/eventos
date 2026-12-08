# Správa uživatelů (WP-B-25)

Kontrakt v `packages/shared/src/contracts.ts` zůstává zachovaný:

- `GET /api/users` → 200, `User[]`, řazení podle e-mailu a ID.
- `PATCH /api/users/:id` s `{ "role": "MEMBER" }` → 200, aktualizovaný `User`.
- Role: `MEMBER`, `ORGANIZER`, `SPACE_MANAGER`, `ADMIN`.
- `User` obsahuje pouze `id`, `email`, `name`, `role`; heslo ani hash se nevrací.
- Obě operace vyžadují administrátora: bez přihlášení 401, ostatní role 403.
- Neplatné tělo změny vrací 400, neexistující uživatel 404 a pokus změnit
  vlastní roli vrací 409. Služba mění pouze roli a zápis auditu vzniká ve stejné transakci.
- Změna role platí při dalším požadavku i pro již vydaný JWT, protože guard
  čte aktuálního uživatele z databáze. Při souběžných změnách služba oprávnění
  ověří znovu pod společným databázovým zámkem.

V **Administraci → Uživatelé a role** lze hledat podle části jména nebo e-mailu a procházet výsledky po stránkách. Web volá `GET /api/users/search` s parametry `q`, `page` a `pageSize`. Výchozí velikost je 25, nejvýše 100. Původní `GET /api/users` zůstává dostupné pro starší klienty.

Admin může založit účet, změnit roli, e-mail či heslo, zneplatnit nebo znovu aktivovat účet a odstranit jej ze správy účtů. Odstranění anonymizuje údaje a zachová navázanou historii. Obnova hesla používá jednorázový e-mailový odkaz. Audit zachytí změny bez ukládání tajných hodnot.

Admin zakládá skupiny pod **Skupiny pro interní akce** a členství mění ve správě konkrétního účtu. Přihlášený organizátor vybírá pro interní koncept ze svých skupin. Členství se použije při příštím API požadavku se stávajícím tokenem. [Oprávnění](RBAC.md)

### Ukázka nad 300 účty

V připravené lokální testovací databázi, jejíž název končí `_test`, spusťte `node scripts/admin-search-demo.mjs` s nastaveným `TEST_DATABASE_URL`. Skript přidá 300 fiktivních účtů se zablokovaným přihlášením. Opakování je idempotentní. V administraci vyhledejte například `ukazka-127` nebo `Ukázkový účet` a ukažte jeden výsledek nebo stránkování. [Snímek správy účtů](images/consultation-admin-search.png)

## Scénář pro review / PR

Administrátor vypíše uživatele a změní členovi postupně každou podporovanou roli.
Odpověď odpovídá sdílenému schématu, databáze uchová roli a ostatní údaje se nemění.
Člen, organizátor a správce prostorů nemohou seznam číst ani měnit role (403),
nepřihlášený dostane 401. Neplatná role vrátí 400, chybějící uživatel 404.
Povýšení člena na administrátora a jeho následné snížení se projeví se stejným JWT.

Automatizované ověření:

- `pnpm check`
- `TEST_DATABASE_URL=postgresql://…/eventos_test pnpm test:integration`
  (PostgreSQL databáze musí být oddělená a mít název končící `_test`).
- Integrační scénář je v `scripts/users-integration.mjs` a je součástí hlavního runneru.
- MSW scénáře jsou v `apps/web/src/mocks/users.test.ts`.

Stav a řešitel se evidují v GitHub Issue; tento dokument nemění stav pracovního balíčku.
