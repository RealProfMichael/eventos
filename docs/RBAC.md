# Oprávnění a vlastnictví (WP-B-02)

Závazná pravidla jsou v [DOMAIN.md](DOMAIN.md#role-a-vlastnictví). RBAC znamená řízení přístupu podle rolí; samotná role ale nestačí pro změnu konkrétní akce. Je potřeba ověřit i vlastníka.

| Operace                                                  | MEMBER       | ORGANIZER    | SPACE_MANAGER | ADMIN   |
| -------------------------------------------------------- | ------------ | ------------ | ------------- | ------- |
| Vytvořit akci (`canOrganize`)                            | ne           | ano          | ano           | ano     |
| Měnit akci (`canManageEvent`)                            | ne           | vlastní      | vlastní       | všechny |
| Schválit/zamítnout rezervaci (`canDecideReservation`)    | ne           | ne           | ano           | ano     |
| Vytvořit/odstranit blokaci (`canManageRoomBlocks`)       | ne           | ne           | ano           | ano     |
| Číst úplný seznam účastníků (`canReadEventParticipants`) | vlastní akce | vlastní akce | vlastní akce  | všechny |

Čtení detailu řídí `canReadEvent`:

- Vlastník a admin vidí akci v každém stavu. Vlastník ji vidí i po změně role na MEMBER, ale nemůže ji měnit.
- Cizí DRAFT nelze číst ani jako účastník nebo správce. Správce musí pro schvalování dostat samostatný omezený přehled rezervace, nikoli celý soukromý detail akce.
- Cizí CANCELLED čtou jen dosavadní účastníci a admin.
- PUBLISHED/COMPLETED s viditelností PUBLIC čtou všichni přihlášení. INTERNAL čte také správce a existující účastník; to není oprávnění zařadit akci do obecného seznamu.
- Účast na akci nezpřístupňuje úplný seznam účastníků ani úpravy akce. Údaj `isParticipant` musí služba odvodit z DB podle pravidel pro daný stav, ne z těla požadavku.

## Použití v backendu

`JwtAuthGuard` ověří token a pro každý požadavek načte současnou roli z databáze. `RolesGuard` s dekorátorem `@Roles` omezuje celé endpointy; ADMIN má přístup i k endpointům pro ostatní role. Politiky v `apps/api/src/common/auth/policies.ts` navíc kontrolují konkrétní operaci a vlastnictví v service vrstvě.

Service nejprve načte entitu, pak zavolá příslušnou politiku s ověřeným `AuthUser` a uloženým `organizerId`. Při zákazu vrátí 403; tam, kde by existence cizí entity prozrazovala soukromá data, vrátí stejnou 404 jako pro neexistující ID. Identitu aktéra ani vlastnictví nesmí převzít z klientského payloadu. Například kontrola konfliktů už používá `canManageEvent` před ignorováním měněné rezervace a pro cizí i chybějící ID vrací 404.

Politika odpovídá jen na otázku oprávnění. I adminovi musí service zvlášť ověřit stav akce/rezervace, čas, kapacitu, dostupnost a souběh. Správce má právo rozhodnout rezervaci, ale tím nezískává právo měnit cizí obsah akce. Potvrzené AI operace používají stejné politiky pod aktuální identitou uživatele.

CRUD akcí, rozhodování a blokace zůstávají balíčkům B-12/B-20/B-22; jejich neimplementované endpointy vracejí oprávněným uživatelům 501. Přírůstek B-13 již používá uvedené politiky pro vytvoření a zrušení rezervace. Úplný seznam rezervací včetně poznámek omezuje na vlastníka/admina; správce dostane schvalovací pohled až v B-20. Vlastník po změně na MEMBER zachová čtení svých rezervací, zápisy má 403. Podrobnosti a omezení jsou v [RESERVATIONS.md](RESERVATIONS.md).

## Ověření

- `pnpm --filter @eventos/api test`: matice všech čtyř rolí, vlastnictví, stavů a viditelnosti; kontrola skutečných dekorátorů zápisových endpointů přes `RolesGuard`.
- `pnpm check`: společné kontroly projektu včetně typů a sestavení.
- `pnpm test:integration`: skutečné HTTP/PostgreSQL ověření rolí na zápisových endpointech (403/501), nepřihlášeného přístupu (401), okamžitého odebrání role a zákazu ignorovat cizí rezervaci organizátorem i správcem (404); admin smí ignorovat cizí rezervaci. Postup pro izolovanou databázi je v [infrastruktuře](05-infrastructure/README.md#integrační-testy).
