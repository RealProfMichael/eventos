# Uložené AI návrhy — WP-A-20 / #48

Přihlášený REST/MCP klient může uložit návrh vytvoření akce, rezervace,
zrušení rezervace nebo přihlášení na akci. Návrh je záznam `AiAction` ve stávající
databázi. Jeho vytvoření nevolá doménové zápisy, audit provedené změny ani
notifikace. Nevzniká rezervace ani přihláška a nemění se akce.

## Kontrakt a oprávnění

`POST /api/ai/actions` vyžaduje Bearer token a přijímá `CreateAiActionSchema`:

```json
{
  "operation": {
    "kind": "CREATE_EVENT",
    "input": { "title": "Seminář AI", "expectedAttendees": 20 }
  }
}
```

Odpověď HTTP 201 odpovídá `AiActionSchema`: `id`, `status: PROPOSED`,
normalizovaná `operation` a UTC `expiresAt`. Server dosadí vlastníka z aktuálního
přihlášení a expiraci za 10 minut. Defaulty vstupu jsou stejné jako při ručním
vytvoření: PUBLIC a zavřené přihlašování. Klient nemůže přepsat `userId`, stav,
expiraci nebo výsledek; taková pole na obálce návrhu se odmítají. Identita
vnořená do doménového vstupu se odstraní stávajícím shared schématem a neukládá se.

| Operace            | Vstup                      | Kontrola při vytvoření návrhu                                  |
| ------------------ | -------------------------- | -------------------------------------------------------------- |
| CREATE_EVENT       | `input: CreateEvent`       | ORGANIZER / SPACE_MANAGER / ADMIN                              |
| CREATE_RESERVATION | `input: CreateReservation` | organizační role, vlastní akce nebo ADMIN, existující místnost |
| CANCEL_RESERVATION | `reservationId`            | organizační role, rezervace vlastní akce nebo ADMIN            |
| REGISTER_FOR_EVENT | `eventId`                  | všechny role, stejná viditelnost akce jako v REST              |

Používají se společné politiky `canOrganize`, `canManageEvent` a `canReadEvent`.
Správce nemůže spravovat cizí akci jen díky své roli. Cizí a neexistující
reference mají stejnou 404. Návrh přihlášení patří vždy volajícímu uživateli.
Role se stejně jako u ostatních endpointů načítá z DB při každém požadavku.
Neplatné tělo/interval nebo nepodporovaná operace je 400, chybějící či neplatný
token 401 a nedostatečná organizační role 403.

Návrh neověřuje aktuální kapacitu, stav akce, termín ani dostupnost rozvrhu
a není příslibem provedení. Tyto business podmínky musí budoucí A-21 znovu
ověřit ve stejné transakci jako zápis, audit AI a změnu stavu návrhu.
Expirace je uložený deadline; tento přírůstek nespouští úklid ani nemění stav
starých návrhů na EXPIRED. Žádné provedení návrhu zatím neexistuje.

## MCP a chat

MCP stdio i HTTP registrují `create_event`, `create_reservation`,
`cancel_reservation` a `register_for_event`. Vrací validovaný `AiAction`
jako textový JSON. Všechny volají výhradně `POST /ai/actions` se stejným
tokenem uživatele; nepoužívají doménové write endpointy ani databázi.
Nástroje mají `readOnlyHint: false` (ukládají návrh), `destructiveHint: false`
a `idempotentHint: false` (opakovaný požadavek vytvoří nový návrh).
Popis nástroje výslovně odlišuje návrh od provedení.

MCP nenabízí nástroj pro confirm/execute. `POST /ai/actions/:id/confirm`
a `POST /ai/actions/:id/cancel` zůstávají 501, protože patří A-21.
Backendový čtecí agent i CLI PoC dál filtrují seznam na původní čtecí nástroje;
žádný návrh automaticky nevytvářejí. Webový panel zůstává čtecí.
Propojení návrhového agenta s kartou Potvrdit/Zrušit patří navazujícímu A-21.

Mock má vlastní `mocks/ai-actions.ts`, sdílí akce/rezervace s ostatními mocky,
ukládá pouze místní návrhy a nepřechází na skutečné API nebo LLM.

## Spuštění a ověření

Stačí plný backend podle [README](../README.md); tento endpoint nepotřebuje
klíč modelu. Používá existující model `AiAction`, bez nové migrace. MCP spusť
po buildu přes `pnpm mcp:http` nebo `pnpm mcp:stdio` s vlastním uživatelským
tokenem podle [návodu MCP](03-architecture/mcp.md).

`pnpm check` zahrnuje kontrakty, odmítnutí nepodporovaných operací,
validaci intervalu, mock oprávnění, HTTP MCP seznam a regresi čtecího asistenta.
`pnpm test:integration` vyžaduje oddělenou `TEST_DATABASE_URL` končící `_test`.
Nový `scripts/ai-actions-integration.mjs` běží přes skutečné REST, HTTP MCP
a PostgreSQL: čtyři operace, expirace, persistence, současní uživatelé,
změněná role se starým tokenem, chybové vstupy a zákaz cizích zásahů.
Porovnává doménové záznamy i audit před/po návrzích. Základní runner dále
kontroluje OpenAPI, stdio MCP a stávající čtecí AI cesty.
Nejde o živé ověření modelu; žádný LLM ani jeho kvóta nejsou potřeba.

A-20 zůstává k review a přijetí, včetně koordinace se zbývajícím A-10 / #33.
Potvrzování A-21 a operativní změny A-23 se tímto neuzavírají.
