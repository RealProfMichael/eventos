# Notifikace (WP-B-23)

## API a oprávnění

Sdílené tvary v `packages/shared` zůstávají zachované:

- `GET /api/notifications` → 200, vlastní `Notification[]`, nejnovější první.
- `POST /api/notifications/:id/read` → 201, vlastní `Notification`.
  Opakování zachovává původní `readAt`. Cizí i neexistující ID vrátí 404.
- `POST /api/notifications/read-all` → 201, `{ updatedCount }`, pouze dosud
  nepřečtené vlastní zprávy. Opakování vrátí nulu.
- `POST /api/events/:id/notify` s `{ message }` → 201, `{ recipientCount }`.
  Zpráva má 1–2000 znaků. Příjemci jsou REGISTERED, WAITLISTED a ATTENDED,
  nikoli CANCELLED. Vyžaduje vlastníka s organizační rolí nebo administrátora.
  MEMBER má 403, cizí/neexistující akce 404, neplatné tělo 400.

Všechny operace vyžadují přihlášení (401). Ani admin nečte cizí schránku.
DTO neobsahuje příjemce, interní deduplikační klíče ani stav SMTP doručování.

Volitelná hlavička `Idempotency-Key` pro `/notify` má 1–128 znaků
`[A-Za-z0-9_.-]`. Klíč je svázán s aktérem a akcí. Stejný klíč a zpráva
vrátí původní počet příjemců bez dalších zpráv, i při souběhu. Jiný text se
stejným klíčem vrací 409. Bez klíče znamená každý požadavek novou zprávu.
Oprávnění se ověřuje i při opakování. Úspěch znamená trvalé uložení in-app
zpráv a jejich zařazení k e-mailovému doručení, nikoli potvrzení příjmu e-mailu.

## Transakce, události a soukromí

`persistDomainNotifications(tx, event)` se awaituje ve stejné transakci jako
změna rezervace, přihlášky nebo akce. Selhání uložení vrátí změnu i audit zpět;
doménová událost se emituje až po commitu. Posluchač pouze probudí SMTP worker.
Pád procesu mezi commitem a EventEmitterem neztratí uložené zprávy.

Automatické zprávy mají výslovný allowlist: pevný název změny, název akce
a odkaz na ni. Nikdy neobsahují celý payload, `changes`, soukromé
`reservation.note`, důvod zamítnutí ani seznam účastníků. Výslovná zpráva
účastníkům obsahuje pouze organizátorem schválené `message` a název akce.

Akce a rezervace upozorňují vlastníka a aktuální účastníky; změna přihlášky
jen jejího uživatele a vlastníka. Zrušení celé akce upozorní i dosavadní
účastníky a nevytváří další zprávy za každou zrušenou rezervaci/přihlášku.
Unikátní `(userId, dedupeKey)` chrání před opakovaným zpracováním zdroje.

Synchronizace STAG již ukládá trvalé `syncRun.stats.eventPending`. Její
posluchač transakčně uloží zprávy pro zasažené rezervace a chybu propaguje,
aby existující dispatcher doručení opakoval. `room.blocked` a budoucí
rezervační zápisy musí použít stejný transakční writer před emitováním.

## Uložení hromadné zprávy

`NotificationMessage` drží společný typ, nadpis, text a odkaz. `Notification` propojuje zprávu s příjemcem a eviduje jeho `readAt`, pokusy o e-mail a `emailSentAt`. Například 300 adresátů stejného oznámení znamená jeden obsah a 300 záznamů doručení. Čtení ve webu a stav SMTP jsou samostatné pro každého příjemce.

Převod starších zpráv zachová ID notifikací i stavy doručení. Pokud se dříve pod stejným klíčem uložily různé texty, zůstanou v oddělených zprávách. API schránky dál vrací stejný formát. U skupinových akcí se při nové rozesílce ověřuje členství příjemců. Předchozí doručená oznámení zůstávají v historii.

## SMTP a opakování

Před spuštěním aplikujte novou migraci `pnpm db:deploy` a vygenerujte Prisma
klienta `pnpm db:generate`. Pro lokální Mailpit platí:

```dotenv
SMTP_HOST=localhost
SMTP_PORT=1025
MAIL_FROM="EventOS <noreply@eventos.local>"
NOTIFICATIONS_EMAIL_ENABLED=true
```

Mailpit v `docker compose` zobrazuje zprávy na `http://localhost:8025`.
`NOTIFICATIONS_EMAIL_ENABLED=false` vypne pouze SMTP; in-app zprávy se ukládají.
Worker běží při startu, po události a každých 30 sekund, nejvýše 50 zpráv
na dávku. Jednotlivou zprávu si atomicky pronajme přes DB token na 60 sekund;
souběžné instance ji běžně neodešlou dvakrát. Odesílá plain text a stabilní
`Message-ID` odvozené od ID notifikace.

SMTP chyba zachová notifikaci, uloží počet pokusů a naplánuje další pokus
s prodlevou od 30 sekund do hodiny. Úspěch uloží `emailSentAt`. Po pádu
procesu se zpráva znovu zpřístupní po vypršení pronájmu; restart neztrácí frontu.
Pro okamžité provozní opakování lze u konkrétních neodeslaných zpráv posunout
`nextEmailAttemptAt` do minulosti; jinak je retry automatické.

In-app zprávy a souběžné požadavky jsou deduplikované v DB. SMTP samo
nezaručuje přesně jedno doručení: při pádu mezi přijetím zprávy SMTP serverem
a uložením `emailSentAt` může vzniknout opakovaný e-mail se stejným Message-ID.
Tuto mezeru nelze odstranit databázovou transakcí přes externí SMTP server.

## Ověření pro review

- `pnpm check`: lint, formátování, typy, testy a build.
- `TEST_DATABASE_URL=postgresql://…/eventos_test pnpm test:integration`:
  skutečné HTTP, PostgreSQL a řízený SMTP server se stejným protokolem jako
  Mailpit; odmítnutí SMTP, retry, souběžné workery, unikátní Message-ID,
  souběh `/notify`, izolace schránek a SQL chyba ukládání bez falešného úspěchu.
- Poznámka `PRIVATE_RESERVATION_NOTE_…` ve skutečné rezervaci se nesmí objevit
  v uložených zprávách ani SMTP DATA; integrační test to kontroluje.
- Typovaný klient `apps/web/src/lib/notifications.ts` a MSW používají stejné
  schéma a ověřují vlastní zprávy, read/read-all, idempotenci a ochranu poznámky.

Stav pracovního balíčku a řešitel se spravují v Issue.
