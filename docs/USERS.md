# Správa uživatelů (WP-B-25)

Kontrakt v `packages/shared/src/contracts.ts` zůstává zachovaný:

- `GET /api/users` → 200, `User[]`, řazení podle e-mailu a ID.
- `PATCH /api/users/:id` s `{ "role": "MEMBER" }` → 200, aktualizovaný `User`.
- Role: `MEMBER`, `ORGANIZER`, `SPACE_MANAGER`, `ADMIN`.
- `User` obsahuje pouze `id`, `email`, `name`, `role`; heslo ani hash se nevrací.
- Obě operace vyžadují administrátora: bez přihlášení 401, ostatní role 403.
- Neplatné tělo změny vrací 400, neexistující uživatel 404. Mění se pouze role;
  další klíče se podle existujícího Zod kontraktu ignorují.
- Změna role platí při dalším požadavku i pro již vydaný JWT, protože guard
  čte aktuálního uživatele z databáze.
- Odebrání vlastní role ADMIN vrací 403. Souběžné změny rolí jsou serializované
  a oprávnění k zápisu se ověřuje uvnitř transakce, aby se dva admini nemohli
  navzájem odebrat.
- Skutečná změna role vytvoří v téže transakci záznam auditu s původní a
  novou rolí a ID přihlášeného administrátora. Opětovné nastavení stejné role
  nový záznam nevytváří.

Frontend má typovaný klient `apps/web/src/lib/users.ts` a odpovídající MSW
handlery v `apps/web/src/mocks/users.ts`. Administrační obrazovka je samostatná práce.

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
