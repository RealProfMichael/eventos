# Akce – WP-B-12

Implementace vychází z původního PR #80 (`4b20c97`) a připojeného masteru
`e8e1151`. Nezavádí druhou službu akcí ani nové REST endpointy.

## Stav a práva

- Organizující role zakládá DRAFT; `organizerId` se bere z ověřeného účtu.
- Koncept čte vlastník a admin. Zveřejněnou interní akci neobsahuje obecný
  veřejný seznam; oprávnění vycházejí z `DOMAIN.md` a společných policies.
- Zápis vyžaduje aktuální organizující roli a vlastnictví nebo admina.
- Publikace vyžaduje právě jednu aktivní rezervaci ve stavu CONFIRMED a aktuální
  úspěšnou kontrolu kapacity, místnosti, rozvrhu, rezervací a blokací.
- CANCELLED/COMPLETED nelze upravovat. Zrušení zavře přihlašování a atomicky
  zruší aktivní rezervace a přihlášky; historie zůstává.
- Dashboard vrací vlastní rozpracované/budoucí akce, rezervace, přihlášky
  na budoucí zveřejněné akce a počet nepřečtených notifikací.

## Opravy blokujícího review

Obnovení `registrationOpen` z false na true u PUBLISHED akce provádí stejné
ověření jedné potvrzené rezervace a dostupnosti jako publikace. Vše probíhá
pod již drženými event→room zámky a s aktuálním transakčním klientem.
Při BLOCK, UNVERIFIED_SCHEDULE, CAPACITY či INACTIVE_ROOM vrátí 409 a nezmění
akci, rezervace ani audit. Přihlašování lze zavřít i během výpadku. Po odstranění
blokace lze znovu otevřít. Kombinovaná změna limitu a přihlašování je atomická.

Shared `CreateEventSchema` i z něj odvozený PATCH omezují počty na kladný
PostgreSQL Int (nejvýše 2 147 483 647). Stejná validace platí pro API a mock;
neplatné klientské hodnoty vracejí 400 bez změny dat či auditu. Tvar requestů
a odpovědí ani databázové schéma se nemění.

Audit vzniká ve stejné databázové transakci jako změna. Doménové události
odcházejí až po commitu; synchronní výjimka ani odmítnutý Promise posluchače
nevrací úspěšně uloženou změnu jako HTTP 500. Trvalé doručování notifikací je
nadále B-23; paměťový event bus není outbox.

## Mock a následné propojení

`src/mocks/events.ts` používá stejné shared schéma a konfliktová pravidla.
Publikace již není trvalý placeholder 409. Úložiště je explicitně exportované
v `event-data.ts`; jeho rezervace a blokace sdílí mock occupancy/search/check.
Vlastní rezervaci lze ignorovat pouze s odpovídajícím oprávněním. Dashboard
filtruje budoucí zveřejněné přihlášky a aplikuje stejné řazení/limity jako API.

Vytváření a rušení rezervací zůstává B-13, UI průvodce FE-11. Při spojení jejich
mocků je nutné použít toto společné úložiště, aby event, reservation a occupancy
handlery viděly stejné záznamy. Samotné připojení několika nezávislých handlerů
není hotová integrace. Připravené rezervace v testech B-12 jsou výslovné fixtures
nezávislého B-13, nikoli tvrzení o implementaci jeho zápisů v B-12.

## Regresní ověření

```powershell
pnpm check
$env:TEST_DATABASE_URL = 'postgresql://eventos:eventos@127.0.0.1:55481/eventos_b12_test?schema=public'
pnpm test:integration
```

Používá se pouze samostatná testovací DB s názvem končícím `_test`. Hlavní
integrační skript zachovává aktuální kontrolu rolí: POST /events pro organizující
role vrací 201, pro MEMBER 403; PATCH neexistující akce 404/403. Guard fixtures
i oba původní cleanup bloky z masteru a B-12 zůstávají zachované.

`scripts/events-integration.mjs` skutečným HTTP/PostgreSQL ověřuje:

- obě numerická pole v POST/PATCH: mez 1 a 2 147 483 647, odmítnutí nuly,
  zlomku a přetečení bez zápisu či nového auditu;
- zveřejněnou akci s blokací: odmítnuté obnovení, shodný stav DB a auditu,
  úspěšnou obnovu po odstranění blokace a možnost zavření během výpadku;
- odmítnutí při starém rozvrhu, neaktivní místnosti, chybějící/PENDING či více
  potvrzených rezervacích;
- pozdní SQL chybu při zápisu auditu: dřívější UPDATE akce se vrátí zpět.

Unit testy doplňují události až po commitu a selhání posluchače. Mock testy
ověřují stejnou publikaci, blokace, kapacitu, číselné meze a oprávnění k ignorování
vlastní rezervace. Celá integrace zahrnuje původní privacy/role scénáře, katalog,
seed, demo, API kontrakty, databázový souběh a MCP.

Při práci na Windows se celý check zastavoval ve dvou nezměněných HTTP testech
MCP s `HPE_INVALID_CHUNK_SIZE`, také na Node 24.22.2. Tento lokální výsledek je
nutné odlišit od zeleného checku v CI výsledné revize; před přijetím je potřeba
zelené CI a nové nezávislé review původních CHANGES_REQUESTED.
