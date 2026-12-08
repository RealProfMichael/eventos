# API smlouvy

Registrace B-14 (`GET/POST /events/:eventId/registrations`,
`DELETE /events/:eventId/registrations/me`) vracejí existující `RegistrationSchema`.
Pravidla kapacity, FIFO, opakování, oprávnění a ověření: [REGISTRATIONS.md](REGISTRATIONS.md).

Zdroj pravdy je `packages/shared/src/contracts.ts` a exportované Zod schéma. Backend je na `/api`, sdílené cesty tento prefix neobsahují. Swagger na `/api/docs` doplňuje request, query a response schémata ze stejných kontraktů; start aplikace selže, pokud smluvený endpoint neexistuje.

Zod validace provádí syntaktickou kontrolu na hranici API. Business služba ověřuje současný stav, vlastnictví, pokrytí, kapacitu a konflikt. DTO obsahuje ISO UTC text, žádné Prisma entity, passwordHash ani nevyžádané interní údaje. Klienti mohou odvodit typ ze schématu přes `z.infer`.

| Tvar                          | Použití                                               |
| ----------------------------- | ----------------------------------------------------- |
| `Building[]`, `Room[]`        | katalog (bez stránkování v základní smlouvě)          |
| `{items, coverage}`           | obsazenost; prázdné items samo nepotvrzuje volno      |
| `{items,total,page,pageSize}` | seznam akcí                                           |
| `EventDetail`                 | akce, rezervace, počty přihlášek a vlastní přihláška  |
| `ConflictCheckResult`         | jednotné vysvětlení konfliktů                         |
| `{items, summary}`            | vyhledávání: doporučení, pokrytí a počty kandidátů    |
| `DomainEvent`                 | interní událost po commitu včetně korelace a payloadu |
| `AiStreamEvent`               | SSE zprávy text/action/tool/error/done                |
| `AiAction`                    | návrh, expirace, stav a případný výsledek             |

Základní auth, katalog, obsazenost, vyhledávání a kontrola konfliktů fungují. Smluvené plánované endpointy uvádějí `workPackage` a do implementace vracejí `501`. Toto není úspěšná prázdná odpověď. HTTP 400 je validace, 401 vypršelé/chybějící přihlášení, 403 oprávnění, 404 nenalezená/nezpřístupněná entita, 409 konflikt se stavem a 500 interní chyba. Chybový tvar je `ApiErrorSchema`.

Boolean query přijímá `true`/`false`; text `false` se nikdy nepřevádí přes obecný truthy coercion. Rozsah je UTC s `start < end`. Vyhledávací okno má nejvýše 31 dnů. Změna pouze jedné hranice PATCH se ověřuje nad sloučeným intervalem.

Nový endpoint: nejprve malý PR se schématem a položkou `ApiContracts`, potom controller s validací, mock s parsováním schématu, klient a smysluplné ověření. API service nikdy nedůvěřuje role/actorType/organizerId z klienta. Přidání stránkování nebo změna odpovědi vyžaduje současnou aktualizaci všech klientů.

## Notifikace (WP-B-23)

`GET /notifications`, `POST /notifications/:id/read`,
`POST /notifications/read-all` a `POST /events/:id/notify` jsou implementované.
Ukládání je transakční, SMTP doručení se opakuje z trvalé fronty. Kontrakt,
oprávnění, volitelný `Idempotency-Key` a Mailpit popisuje
[NOTIFICATIONS.md](NOTIFICATIONS.md).

## Audit (WP-B-24)

`GET /audit` vrací `AuditLog[]` a zachovává filtry `entityType`, `entityId`
a `actorType`. Admin čte vše, vlastník historii své akce a souvisejících rezervací
a přihlášek, ostatní pouze vlastní přihlášku. Cizí i neexistující entity vracejí
prázdný seznam. Transakční zápis, serverový původ aktéra, klient, mock a scénáře
ověření popisuje [AUDIT.md](AUDIT.md).

## Synchronizace STAG

Admin synchronizace je implementovaná: `POST /admin/stag/sync` přijímá `StagSyncRequestSchema` a vrací **202 `{runId}`**, nikoli úspěch importu. `GET /admin/stag/runs?limit=20` vrací `StagSyncRun[]` s uloženým stavem a výsledky. Obě operace vyžadují ADMIN; druhý současný běh dostane 409. Rozsah, cron, částečné selhání a obnova přerušených běhů jsou v [návodu I-04](STAG-SYNC-RUNS.md). Nový požadavek má explicitní budovy a období, proto musí klient posílat JSON tělo. FE mock nevytváří LIVE data.

## Dostupnost a konflikty

Rezervační zápisy a seznam (`GET/POST /reservations`, `POST /reservations/{id}/cancel`)
jsou implementované jako závislý přírůstek B-13. Formát request/response se nemění;
platí HTTP 200 pro seznam a 201 pro create/cancel, 409 pro business konflikt.
Oprávnění, viditelnost poznámek, atomický audit a zbývající integraci s B-12
popisuje [návod rezervací](RESERVATIONS.md).

Správce prostor a admin načtou čekající žádosti přes `GET /reservations/approval-queue`.
Položka obsahuje ID rezervace a místnosti, termín, stav a požadovanou kapacitu.
`POST /reservations/{id}/approve` a `POST /reservations/{id}/reject` vrací 201
a uloží rozhodnutí i případný `reason` do auditu. Schválení znovu ověří kapacitu,
pokrytí a konflikty. Neaktuální žádost nebo kolize vrací 409. Opakování téhož
rozhodnutí vrátí uložený stav. Změna rezervace a blokace patří B-21 a B-22.

`POST /availability/search` i `POST /availability/check` jsou implementované čtecí operace s HTTP 200. Vyžadují přihlášení. Search přijímá `AvailabilitySearchSchema` a vrací `AvailabilityResponseSchema`, tedy objekt místo původně plánovaného pole. Současně jsou upraveny Swagger, mock i web; budoucí MCP tool musí parsovat tento objekt.

`summary` obsahuje počty před aplikací `limit`: `matchingRooms` odpovídá tvrdým filtrům, `verifiedRooms` má úplné ověřené pokrytí okna, `unverifiedRooms` je rozdíl a `availableRooms` počet skutečně vhodných místností. Položka zahrnuje místnost, celé volné úseky `freeSlots`, zdroj/pokrytí, obsazenost, skóre a důvody. Chybějící `durationMinutes` požaduje celé okno; uvedená délka musí být alespoň 15 minut a vejít se do okna. Pravidla řazení popisuje [návod](ROOM-SEARCH.md).

Check vrací `{ok, conflicts}`. Business konflikt má HTTP 200 s `ok=false`. Ve veřejném API lze `ignoreReservationId` použít jen pro rezervaci spravovanou volajícím. Cizí i neexistující ID vrátí 404. Vytvoření i schválení používají stejná pravidla dostupnosti pod společnými zámky. Schválení má vlastní kontrolu role a při vyhodnocení vynechá právě zpracovávanou žádost.

## Akce (WP-B-12)

`GET /events`, `GET /events/:id`, `POST /events`, `PATCH /events/:id`,
`POST /events/:id/publish`, `POST /events/:id/cancel` a `GET /me/dashboard`
používají stávající shared kontrakty. Podrobnosti stavů, práv, auditu a regresí:
[EVENTS.md](EVENTS.md).

`expectedAttendees` a volitelný `capacityLimit` jsou celá čísla v rozsahu
1 až 2 147 483 647 pro POST i PATCH. Neplatná hodnota vrací 400 bez zápisu.
Znovuotevření přihlašování zveřejněné akce vyžaduje právě jednu CONFIRMED
rezervaci, kapacitu a dostupnost ověřenou ve stejné transakci pod event/room
zámky. Blokace nebo neověřený rozvrh vrací 409 bez změny a auditu.

## AI návrhy (WP-A-20)

`POST /ai/actions` přijímá `CreateAiActionSchema`, tělo `{ operation }`, a vrací
201 `AiActionSchema`. Podporuje CREATE_EVENT, CREATE_RESERVATION,
CANCEL_RESERVATION a REGISTER_FOR_EVENT. Vlastníka, stav PROPOSED a expiraci
za 10 minut určuje server. Neprovádí změnu akce/rezervace/přihlášky.
Neplatné tělo nebo nepodporovaná operace vrací 400, chybějící přihlášení 401,
nedostatečná organizační role 403 a cizí/neexistující reference 404.
REST, MCP i chat sdílejí limit 30 uložených návrhů na uživatele za posledních
60 sekund; překročení vrací 429. Neprovedené návrhy bez výsledku se uklízejí
24 hodin po expiraci. Provedené akce a audit zůstávají zachované.
S `AI_DRAFT_PROPOSALS_ENABLED=true` používá endpoint stejnou službu jako chat.
Confirm/cancel vrací 200; confirm přijímá CREATE_EVENT, PLAN_RESERVATION a
navazující CREATE_RESERVATION z REST/MCP. Poslední operace používá existující
akci, zachová poznámku a vrací výsledek s `eventId`, `reservationId` a
`reservationStatus` (PENDING/CONFIRMED). Potvrzení CANCEL_RESERVATION a
REGISTER_FOR_EVENT vrací 409 bez doménového zápisu; cizí vlastník
má 404. Vypnutá funkce odmítá nové návrhy 403 a resolve 404.
[Přesný rozsah, MCP nástroje a ověření](AI-ACTIONS.md).
