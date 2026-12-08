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
vytvoření: PUBLIC a zavřené přihlašování. U CREATE_EVENT společný návrhový tok
vždy normalizuje `registrationOpen=false`, i když klient požádá o otevření.
Klient nemůže přepsat `userId`, stav,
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

REST/MCP návrhy používají stejný `AiDraftActions` jako chat z PR #112.
Přepínač `AI_DRAFT_PROPOSALS_ENABLED=true` je společný pro vytvoření i vyřízení.
Při vypnutí je nový návrh odmítnut 403 a confirm/cancel 404.

REST, MCP i chat sdílejí limit 30 uložených návrhů na uživatele za posledních
60 sekund. Další návrh vrátí HTTP 429; zrušení ani potvrzení limit neobnoví.
Kontrola a uložení jsou pod databázovým zámkem uživatele, takže limit platí
i pro souběžné požadavky a více API instancí. Používá se čas databáze.

Při startu API a každou minutu běží úklid nejvýše 500 starých návrhů.
Odstraní jen PROPOSED/CANCELLED/EXPIRED/FAILED bez výsledku, jejichž expirace
je starší než 24 hodin. Zámky jsou společné s potvrzovacím resolverem;
EXECUTED, návrhy s výsledkem a audit se nemažou. Při větší frontě pokračuje
další dávka v následující minutě. Migrace přidává pouze indexy pro limit a úklid.

Shared `AiConfirmableOperationSchema` výslovně povoluje potvrzení CREATE_EVENT
a PLAN_RESERVATION. První vytvoří DRAFT se zavřeným přihlašováním; druhý
je ověřený plán z chatových nástrojů a může vytvořit koncept i rezervaci.
REST/MCP endpoint nepřijímá PLAN_RESERVATION od klienta s vlastními popisky.
`AiProposalOnlyOperationSchema` zahrnuje CREATE_RESERVATION, CANCEL_RESERVATION
a REGISTER_FOR_EVENT: zatím nemají vykonavatele. Confirm vlastníka vrátí 409
a nezmění návrh, doménová data ani audit. Tyto návrhy nezaručují dostupnost,
budoucí termín, kapacitu ani přípustný stav akce.

Všechny návrhy mají společný resolver: cizí vlastník má 404, zrušení návrhu
vede na CANCELLED a prošlá platnost na EXPIRED. Potvrditelné operace znovu
ověří aktuální roli pod zámkem účtu a provedou změnu, audit AI a stav EXECUTED
v jedné transakci; dvojí confirm vrátí stejný výsledek. Při rezervaci se znovu
ověří dostupnost a konflikty společnou rezervační službou. Neexistuje druhý
potvrzovací endpoint, vykonavatel ani auditní identita z klienta.

## MCP a chat

MCP stdio i HTTP registrují `create_event`, `create_reservation`,
`cancel_reservation` a `register_for_event`. Vrací validovaný `AiAction`
jako textový JSON. Všechny volají výhradně `POST /ai/actions` se stejným
tokenem uživatele; nepoužívají doménové write endpointy ani databázi.
Nástroje mají `readOnlyHint: false` (ukládají návrh), `destructiveHint: false`
a `idempotentHint: false` (opakovaný požadavek vytvoří nový návrh).
Popis nástroje výslovně odlišuje návrh od provedení.

MCP nenabízí nástroj pro confirm/execute. `POST /ai/actions/:id/confirm`
a `POST /ai/actions/:id/cancel` používají existující tok #112 a HTTP 200 při úspěchu.
Backend a CLI filtrují nové MCP návrhové nástroje; chat navrhuje pomocí svých
`propose_event_draft` a `propose_reservation` z #112. Webová potvrzovací karta
používá stejný shared seznam podporovaných operací. Nepodporovaný typ zobrazí
výslovně bez potvrzovacího tlačítka. Model sám návrhy nepotvrzuje.

Mock má vlastní `mocks/ai-actions.ts`, sdílí akce/rezervace s ostatními mocky,
ukládá pouze místní návrhy a nepřechází na skutečné API nebo LLM.
Mock vrací 404 pro cizí návrhy, 409 pro typy bez vykonavatele a umí místně
zrušit či expirovat návrh. Potvrzení konceptu v offline fixture vrací výslovnou
501; skutečný zápis se ověřuje přes API/PostgreSQL, nikoli tímto mockem.

## Spuštění a ověření

Stačí plný backend podle [README](../README.md); tento endpoint nepotřebuje
klíč modelu. Zapni `AI_DRAFT_PROPOSALS_ENABLED=true`. Přírůstek používá existující
model `AiAction`; nová migrace přidává dva indexy pro limit a úklid.
Po aktualizaci větve použij `pnpm db:deploy`. MCP spusť
po buildu přes `pnpm mcp:http` nebo `pnpm mcp:stdio` s vlastním uživatelským
tokenem podle [návodu MCP](03-architecture/mcp.md).

`pnpm check` zahrnuje kontrakty, odmítnutí nepodporovaných operací,
validaci intervalu, mock oprávnění, HTTP MCP seznam a regresi čtecího asistenta.
`pnpm test:integration` vyžaduje oddělenou `TEST_DATABASE_URL` končící `_test`.
Nový `scripts/ai-actions-integration.mjs` běží přes skutečné REST, HTTP MCP
a PostgreSQL: čtyři operace, expirace, persistence, současní uživatelé,
změněná role se starým tokenem, chybové vstupy a zákaz cizích zásahů.
Porovnává doménové záznamy i audit před/po návrzích a odmítnutých potvrzeních
všech tří nepodporovaných typů. REST koncept se potvrzuje souběžně přes
společný resolver s jediným auditem AI. Základní HTTP AI regrese zachovává
potvrzení chatového konceptu a PLAN_RESERVATION včetně rezervace a auditu.
Základní runner dále
kontroluje OpenAPI, stdio MCP a stávající čtecí AI cesty.
Nejde o živé ověření modelu; žádný LLM ani jeho kvóta nejsou potřeba.

`scripts/ai-action-storage-integration.mjs` běžnými REST/MCP požadavky ověřuje
HTTP 429, souběh na posledním místě, společný limit obou transportů, neúčinnost
obcházení přes zrušení a obnovu kapacity po časovém okně. Skutečný periodický
worker odstraní staré neprovedené návrhy a zachová provedenou akci i její audit.

A-20 zůstává k review a přijetí, včetně koordinace se zbývajícím A-10 / #33.
PR #113 navazuje přímo na master po přijetí #112 a konzultačních oprav #127.
PR #117 doplňuje potvrzení CREATE_RESERVATION nad tímto návrhem.
Zbývající vykonavatele A-21 a operativní změny A-23 tímto neuzavíráme.
