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

## Synchronizace STAG

Admin synchronizace je implementovaná: `POST /admin/stag/sync` přijímá `StagSyncRequestSchema` a vrací **202 `{runId}`**, nikoli úspěch importu. `GET /admin/stag/runs?limit=20` vrací `StagSyncRun[]` s uloženým stavem a výsledky. Obě operace vyžadují ADMIN; druhý současný běh dostane 409. Rozsah, cron, částečné selhání a obnova přerušených běhů jsou v [návodu I-04](STAG-SYNC-RUNS.md). Nový požadavek má explicitní budovy a období, proto musí klient posílat JSON tělo. FE mock nevytváří LIVE data.

## Dostupnost a konflikty

Rezervační zápisy a seznam (`GET/POST /reservations`, `POST /reservations/{id}/cancel`)
jsou implementované jako závislý přírůstek B-13. Formát request/response se nemění;
platí HTTP 200 pro seznam a 201 pro create/cancel, 409 pro business konflikt.
Oprávnění, viditelnost poznámek, atomický audit a zbývající integraci s B-12
popisuje [návod rezervací](RESERVATIONS.md). Ostatní rezervační operace B-20/B-21/B-22
zůstávají 501.

`POST /availability/search` i `POST /availability/check` jsou implementované čtecí operace s HTTP 200. Vyžadují přihlášení. Search přijímá `AvailabilitySearchSchema` a vrací `AvailabilityResponseSchema`, tedy objekt místo původně plánovaného pole. Současně jsou upraveny Swagger, mock i web; budoucí MCP tool musí parsovat tento objekt.

`summary` obsahuje počty před aplikací `limit`: `matchingRooms` odpovídá tvrdým filtrům, `verifiedRooms` má úplné ověřené pokrytí okna, `unverifiedRooms` je rozdíl a `availableRooms` počet skutečně vhodných místností. Položka zahrnuje místnost, celé volné úseky `freeSlots`, zdroj/pokrytí, obsazenost, skóre a důvody. Chybějící `durationMinutes` požaduje celé okno; uvedená délka musí být alespoň 15 minut a vejít se do okna. Pravidla řazení popisuje [návod](ROOM-SEARCH.md).

Check vrací `{ok, conflicts}`; business konflikt má HTTP 200 s `ok=false`, ne transportní chybu. `ignoreReservationId` lze použít jen pro rezervaci spravovanou volajícím; cizí i neexistující ID vrátí 404. Výsledek kontroly není rezervace ani záruka budoucího zápisu. B-13/B-20 musí pod společnými zámky znovu ověřit současná data přes `AvailabilityService.check(input, actor, tx)`; předat sloučený výsledný interval při PATCH. Žádná druhá kontrola konfliktů pro AI.

## Blokace místností (WP-B-22)

`GET /room-blocks` vrací blokace seřazené podle začátku. `POST /room-blocks` a `DELETE /room-blocks/{id}`
smí správce prostor a admin. Vytvoření běží pod stejným zámkem místnosti jako rezervace, vrací 201
s `{ id, affectedReservationIds }` (aktivní rezervace PENDING a CONFIRMED, které se s blokací překrývají;
pouhý dotyk hranic se nepočítá) a po commitu emituje `room.blocked`. Neexistující místnost nebo blokace
vrací 404. Blokace samotné rezervace nemění; jejich změnu a alternativy řeší B-21. Ve stejné
transakci ale zavře přihlašování zasažených akcí a zapíše to do auditu (UC5 *a); zámky místnosti i
zasažených akcí se berou najednou v seřazeném pořadí. Smazání blokace přihlašování znovu neotevře. Blokace se okamžitě
promítne do dostupnosti, takže brání novým rezervacím i schválení čekající žádosti v daném intervalu.
Mock ve webu sdílí blokace s dostupností a rezervacemi.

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
