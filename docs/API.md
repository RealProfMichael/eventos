# API smlouvy

Zdroj pravdy je `packages/shared/src/contracts.ts` a exportované Zod schéma. Backend je na `/api`, sdílené cesty tento prefix neobsahují. Swagger na `/api/docs` doplňuje request, query a response schémata ze stejných kontraktů; start aplikace selže, pokud smluvený endpoint neexistuje.

Zod validace provádí syntaktickou kontrolu na hranici API. Business služba ověřuje současný stav, vlastnictví, pokrytí, kapacitu a konflikt. DTO obsahuje ISO UTC text, žádné Prisma entity, passwordHash ani nevyžádané interní údaje. Klienti mohou odvodit typ ze schématu přes `z.infer`.

| Tvar                          | Použití                                               |
| ----------------------------- | ----------------------------------------------------- |
| `Building[]`, `Room[]`        | katalog (bez stránkování v základní smlouvě)          |
| `{items, coverage}`           | obsazenost; prázdné items samo nepotvrzuje volno      |
| `{items,total,page,pageSize}` | seznam akcí                                           |
| `EventDetail`                 | akce, rezervace, počty přihlášek a vlastní přihláška  |
| `ConflictCheckResult`         | jednotné vysvětlení konfliktů                         |
| `DomainEvent`                 | interní událost po commitu včetně korelace a payloadu |
| `AiStreamEvent`               | SSE zprávy text/action/tool/error/done                |
| `AiAction`                    | návrh, expirace, stav a případný výsledek             |

Základní auth/katalog/obsazenost fungují. Smluvené plánované endpointy uvádějí `workPackage` a do implementace vracejí `501`. Toto není úspěšná prázdná odpověď. HTTP 400 je validace, 401 vypršelé/chybějící přihlášení, 403 oprávnění, 404 nenalezená/nezpřístupněná entita, 409 konflikt se stavem a 500 interní chyba. Chybový tvar je `ApiErrorSchema`.

Boolean query přijímá `true`/`false`; text `false` se nikdy nepřevádí přes obecný truthy coercion. Rozsah je UTC s `start < end`. Vyhledávací okno má nejvýše 31 dnů. Změna pouze jedné hranice PATCH se ověřuje nad sloučeným intervalem.

Nový endpoint: nejprve malý PR se schématem a položkou `ApiContracts`, potom controller s validací, mock s parsováním schématu, klient a smysluplné ověření. API service nikdy nedůvěřuje role/actorType/organizerId z klienta. Přidání stránkování nebo změna odpovědi vyžaduje současnou aktualizaci všech klientů.
