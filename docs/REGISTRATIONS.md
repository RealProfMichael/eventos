# WP-B-14 – přihlášky a čekací listina

Implementace navazuje na přijaté B-12/B-13 z masteru `f010905`.
Databázové schéma ani REST odpovědi se nemění. Existující tři kontrakty už
nemají značku neimplementovaného B-14; připravený klient FE-13 může nabídnout
zápisy. FE-13 ani jeho větev tento balíček nepřebírá.

## HTTP a oprávnění

| Metoda a cesta                             | Výsledek                                                       |
| ------------------------------------------ | -------------------------------------------------------------- |
| `POST /events/:eventId/registrations`      | 201, vlastní `RegistrationSchema`, REGISTERED nebo WAITLISTED  |
| `DELETE /events/:eventId/registrations/me` | 200, vlastní přihláška CANCELLED                               |
| `GET /events/:eventId/registrations`       | 200, pole `RegistrationSchema`, pouze vlastník akce nebo ADMIN |

Identitu určuje přihlášený uživatel. Tělo POST/DELETE není potřeba a nemůže
podvrhnout uživatele, stav ani aktéra auditu. Seznam obsahuje i historii
CANCELLED/ATTENDED, řazenou podle `createdAt`, poté ID, bez údajů uživatelského
profilu. Ostatní uživatelé mají vlastní přihlášku a počty v detailu akce.

Bez tokenu API vrací 401. Neexistující/nepřístupná akce i neoprávněný seznam
vrací stejnou 404. Chybějící vlastní přihláška při DELETE vrací 404. Neplatný
stav/termín nebo zavřené nové přihlašování vrací 409 bez změny.

Přihlásit se mohou všechny role, pokud akci smějí číst: musí být PUBLISHED,
mít otevřené přihlašování a právě jednu aktivní rezervaci CONFIRMED s budoucím
začátkem. INTERNAL zachovává pravidla čtení B-12.

## Kapacita, FIFO a opakování

Každý zápis bere stejný transakční advisory zámek `event:<id>` jako B-12/B-13.
Po získání zámku znovu načte stav. Limit je `capacityLimit ?? expectedAttendees`;
REGISTERED i ATTENDED spotřebovávají místo, plno vede na WAITLISTED.
Unikátní klíč `(eventId,userId)` zůstává databázovou pojistkou.

Opakovaný POST aktivní přihlášku vrátí beze změny, auditu a posunu pořadí,
pokud stále platí podmínky přihlášení. Znovupřihlášení CANCELLED zachová ID,
ale nastaví nový `createdAt`. Čas přiděluje až pod zámkem, striktně za dosavadní
vstupy, i při shodě hodin nebo čekání transakce na zámek. FIFO je podle
`createdAt`, poté ID. Po zvětšení limitu dostanou volná místa nejprve dosavadní
čekající, teprve potom nový zájemce.

Odhlášení aktivní přihlášky vyžaduje PUBLISHED akci, ale ne otevřené přijímání.
ATTENDED nelze odhlásit. Opakované DELETE CANCELLED vrací stejný záznam bez
auditu, také po zrušení celé akce v B-12. Uvolněná místa obsadí nejstarší
čekající v téže transakci, pokud stále existuje právě jedna budoucí potvrzená
rezervace. Při chybějícím/začatém termínu je odhlášení možné, ale nevzniká nová
potvrzená účast.

## Audit a mock

Vytvoření/znovupřihlášení (`created`), odhlášení (`cancelled`) a každý posun
(`promoted`) ukládají původní/novou přihlášku a aktéra USER ve stejné transakci.
Selhání auditu vrátí zpět i odhlášení a posun fronty. `registration.created`
(také pro posun čekajícího) a `registration.cancelled` se emitují po commitu.
Chyba odběratele nezmění úspěšný výsledek; perzistentní doručování je B-23.

`apps/web/src/mocks/registrations.ts` používá výhradně společné `event-data.ts`.
Detail, dashboard i přihlášky vidí stejné záznamy. Mock drží stejné stavy,
oprávnění, kapacitu, FIFO a replay; nenahrazuje PostgreSQL zámky ani audit.

## Ověření

- Jednotkové testy API: zámek, audit/commit/emit pořadí, chyba auditu i commitu,
  chyba odběratele, replay, znovupřihlášení, oprávnění.
- Testy HTTP mocků: detail/počty, kapacita, FIFO, replay, znovupřihlášení,
  soukromí a odhlášení při zavřeném přijímání.
- `pnpm test:integration` spouští `scripts/registrations-integration.mjs`:
  skutečné HTTP/PostgreSQL, závod o poslední místo, duplicitní uživatel,
  souběh odhlášení a přihlášení, FIFO včetně shodných časů a rejoin, kapacita,
  role/soukromí, neplatné stavy a selhání auditu při vytvoření i posunu.
  Ověřuje také celý HTTP tok B-12 → B-13 → B-14.

Použít pouze vlastní DB končící `_test`. Runner ověřuje migrace, opakovaný
offline seed a po scénáři uklidí vlastní entity.

### Výsledek ověření 4. 11. 2026

- Celý `pnpm check` prošel v izolovaném Linuxu pod Node 24.22.2: 402 testů
  (242 API, 44 shared, 77 web, 30 MCP, 9 ai-core), plán, lint, formát, typy a build.
- Celá `pnpm test:integration` prošla na PostgreSQL 17 v nové
  `eventos_b14_linux_test`, včetně B-14 a ostatních integračních scénářů.
- Chromium proti skutečnému B-14 API/PG a lokálnímu preview FE-13 `07fc9d4`
  ověřil přihlášení REGISTERED/WAITLISTED, odhlášení při zavřeném přijímání,
  FIFO posun, rejoin se stejným ID, obnovené serverové počty, zákaz seznamu
  účastníků pro MEMBER a desktop/mobil. Screenshoty byly vizuálně zkontrolovány.
- Na Windows jsou B-14 PG scénáře také zelené, ale celkové ověření zde stále
  reprodukuje dřívější chyby MCP chunků a AI HTTP streamu. Linuxové ověření
  nevysvětluje jejich příčinu. Žádné testy ani bezpečnostní kontroly se nevypínaly.

### Předání FE-13

Odstranění stub značek aktivuje připravený klient beze změny jeho kontraktu.
V `events-pages.test.tsx` je před začleněním FE-13 nutné aktualizovat čtecí
scénář `renders Prague times, real counts and own WAITLISTED state...`:
místo hlášky o nedostupnosti a nepřítomného tlačítka nyní očekávat dostupné
`Odhlásit se`. Řízené HTTP odpovědi v testech klienta zůstávají užitečné pro
chyby, ale FIFO a souběh dokládá nová skutečná B-14 integrace. Lokální browser
preview nijak neměnilo ani nepushovalo kolegovu větev a nenahrazuje CI/review
konečného propojení FE-13.
