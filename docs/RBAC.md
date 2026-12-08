# Oprávnění a vlastnictví (WP-B-02)

Závazná pravidla jsou v [DOMAIN.md](DOMAIN.md#role-a-vlastnictví). RBAC znamená řízení přístupu podle rolí; samotná role ale nestačí pro změnu konkrétní akce. Je potřeba ověřit i vlastníka.

| Operace                                                  | MEMBER       | ORGANIZER    | SPACE_MANAGER | ADMIN   |
| -------------------------------------------------------- | ------------ | ------------ | ------------- | ------- |
| Vytvořit akci (`canOrganize`)                            | ne           | ano          | ano           | ano     |
| Měnit akci (`canManageEvent`)                            | ne           | vlastní      | vlastní       | všechny |
| Schválit/zamítnout rezervaci (`canDecideReservation`)    | ne           | ne           | ano           | ano     |
| Vytvořit/odstranit blokaci (`canManageRoomBlocks`)       | ne           | ne           | ano           | ano     |
| Číst úplný seznam účastníků (`canReadEventParticipants`) | vlastní akce | vlastní akce | vlastní akce  | všechny |
| Spravovat účty, skupiny a pravidla místností             | ne           | ne           | ne            | ano     |

Čtení detailu řídí `canReadEvent`:

- Vlastník a admin vidí akci v každém stavu. Vlastník ji vidí i po změně role na MEMBER, ale nemůže ji měnit.
- Cizí DRAFT nelze číst ani jako účastník nebo správce. Správce musí pro schvalování dostat samostatný omezený přehled rezervace, nikoli celý soukromý detail akce.
- Cizí CANCELLED čtou jen dosavadní účastníci a admin.
- PUBLISHED/COMPLETED s viditelností PUBLIC čtou všichni přihlášení. INTERNAL čte také správce a existující účastník; to není oprávnění zařadit akci do obecného seznamu.
- Admin může při založení účtu rovnou vybrat skupinu. Skupinu lze přejmenovat a zrušit, pokud ji nepoužívá žádná akce včetně historie.
- Pořadatel s právem spravovat akci nebo admin může změnit její viditelnost i po zveřejnění. Při novém omezení na skupinu musí do ní patřit všichni současní účastníci včetně čekajících.
- U INTERNAL se skupinou má správce při rozhodování pouze schvalovací přehled. Přístup k cizímu zveřejněnému obsahu, záznamu v kalendáři nebo přihlášce vyžaduje příslušné členství. Právo vlastníka a admina je nezávislé na členství.
- Účast na akci nezpřístupňuje úplný seznam účastníků ani úpravy akce. Údaj `isParticipant` musí služba odvodit z DB podle pravidel pro daný stav, ne z těla požadavku.

## Použití v backendu

`JwtAuthGuard` ověří token a pro každý požadavek načte současnou roli a členství z databáze. `RolesGuard` s dekorátorem `@Roles` omezuje celé endpointy. Politiky v `apps/api/src/common/auth/policies.ts` navíc kontrolují konkrétní operaci a vlastnictví v service vrstvě.

Service nejprve načte entitu, pak zavolá příslušnou politiku s ověřeným `AuthUser` a uloženým `organizerId`. Při zákazu vrátí 403; tam, kde by existence cizí entity prozrazovala soukromá data, vrátí stejnou 404 jako pro neexistující ID. Identitu aktéra ani vlastnictví nesmí převzít z klientského payloadu. Například kontrola konfliktů už používá `canManageEvent` před ignorováním měněné rezervace a pro cizí i chybějící ID vrací 404.

Politika odpovídá jen na otázku oprávnění. I adminovi musí service zvlášť ověřit stav akce/rezervace, čas, kapacitu, dostupnost a souběh. Správce má právo rozhodnout rezervaci, ale tím nezískává právo měnit cizí obsah akce. Potvrzené AI operace používají stejné politiky pod aktuální identitou uživatele.

Úplný seznam rezervací včetně poznámek je dostupný vlastníkovi akce a adminovi. Schvalovací fronta má samostatný endpoint pro správce prostor a admina. Obsahuje místnost, termín, kapacitu a informaci, zda může přihlášený správce položku schválit. Žadatel ani pořadatel ji sám neschválí ani s rolí ADMIN. Odpověď při rozhodnutí skrývá poznámku cizí rezervace před správcem. Vlastník po změně na MEMBER zachová čtení svých rezervací a zápisy mají odpověď 403. [Rezervace](RESERVATIONS.md)

## Ověření

- `pnpm --filter @eventos/api test`: matice všech čtyř rolí, vlastnictví, stavů a viditelnosti; kontrola skutečných dekorátorů zápisových endpointů přes `RolesGuard`.
- `pnpm check`: společné kontroly projektu včetně typů a sestavení.
- `pnpm test:integration`: skutečné HTTP/PostgreSQL ověření rolí na zápisových endpointech (403/501), nepřihlášeného přístupu (401), okamžitého odebrání role a zákazu ignorovat cizí rezervaci organizátorem i správcem (404); admin smí ignorovat cizí rezervaci. Postup pro izolovanou databázi je v [infrastruktuře](05-infrastructure/README.md#integrační-testy).
