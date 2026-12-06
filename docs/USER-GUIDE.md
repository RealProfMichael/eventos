# Uživatelská příručka EventOS

Příručka je pro člověka, který chce systém spustit a použít ho. Popisuje společnou verzi s napojenými akcemi, schvalováním, notifikacemi, historií, účty a potvrzovanými návrhy asistenta. Vývojářské detaily jsou v [README](../README.md).

## Co systém dělá

EventOS plánuje univerzitní akce nad obsazeností místností z UHK STAG. V prohlížeči jdou katalog, rozvrh, hledání termínu, kalendář, akce, přihlášky, schvalování rezervací, notifikace a historie změn.

Asistent umí číst stejná data jako přihlášený člověk. Rezervaci nebo koncept sám nezapíše. Když je v `apps/api/.env` zapnuté `AI_DRAFT_PROPOSALS_ENABLED=true`, připraví kartu a změna vznikne až po **Potvrdit koncept** nebo **Potvrdit rezervaci**. Bez tohoto přepínače chat jen odpovídá.

Vlastní rezervace EventOS se do STAG nezapisují a nejsou oficiální rezervací univerzity.

## Spuštění

Potřebuješ Git, Node.js 24 a pnpm 10.34.6.

### Vyzkoušení bez databáze

```powershell
git clone https://github.com/RealProfMichael/eventos.git
cd eventos
pnpm install --frozen-lockfile
pnpm setup:mock
pnpm dev
```

Otevři [http://localhost:5173](http://localhost:5173). Data jsou uložená ukázka, ne živý STAG. U nové akce a v chatu je na to upozornění. Obrazovka, která v ukázce ještě není napojená, zůstane u plánu a nevolá tajně skutečné API.

### Skutečné API a databáze

Navíc potřebuješ Docker. `pnpm db:up` spustí jen Postgres, Mailpit a Adminer. API a web pořád běží na tvém počítači. `pnpm dev:full` spustí API a web, nespustí MCP.

```powershell
pnpm setup:full
pnpm db:up
pnpm db:deploy
pnpm db:seed
pnpm build
pnpm dev:full
```

V druhém terminálu, ve stejném adresáři, spusť MCP. Bez předchozího `pnpm build` příkaz `pnpm mcp:http` soubor `apps/mcp/dist` nenajde.

```powershell
pnpm mcp:http
```

Do `apps/api/.env` doplň `GOOGLE_GENERATIVE_AI_API_KEY`. API volá MCP na `MCP_URL`, výchozí je `http://localhost:3001/mcp`. Bez běžícího MCP a bez klíče plný chat neodpoví. Ukázkový režim klíč ani MCP nepotřebuje.

| Co                | Adresa                                                               |
| ----------------- | -------------------------------------------------------------------- |
| Aplikace          | http://localhost:5173                                                |
| API               | http://localhost:3000/api                                            |
| Popis API         | http://localhost:3000/api/docs                                       |
| MCP               | http://127.0.0.1:3001/mcp                                            |
| Zachycené e-maily | http://localhost:8025                                                |
| Databáze          | http://localhost:8080, server `postgres`, uživatel i heslo `eventos` |

`pnpm db:seed` nahraje demo účty a katalog s rozvrhy z uložených dat STAG. Není to živé stažení. Ověřený rozvrh má osm místností v období od září 2026 do ledna 2027. Ostatní místnosti zůstávají neověřené. Živé stažení spouští administrátor v **Administraci** tlačítkem **Spustit synchronizaci**. Automatické stahování je vypnuté, dokud v `apps/api/.env` nenastavíš `STAG_SYNC_ENABLED=true`.

Příkaz `pnpm db:reset` a `docker compose down -v` smažou data. Na databázi, ve které už něco máš, je nepoužívej.

Když je obsazený port 5432, uprav mapování v `docker-compose.yml` a stejný port dej do `DATABASE_URL`. Podrobnosti jsou v [infrastruktuře](05-infrastructure/docker.md).

## Účet

Heslo všech demo účtů je `eventos123`.

| E-mail                    | Role            | Co v menu uvidí navíc                        |
| ------------------------- | --------------- | -------------------------------------------- |
| student@eventos.local     | člen            | přehled, akce, kalendář, katalog, notifikace |
| organizator@eventos.local | organizátor     | hledání místnosti a historii vlastních akcí  |
| spravce@eventos.local     | správce prostor | schvalování                                  |
| admin@eventos.local       | administrátor   | administraci a historii všech záznamů        |

**Založit účet účastníka** je na přihlašovací stránce. Vyplníš jméno, e-mail a heslo o délce alespoň 8 znaků. Nový účet je člen, stejná práva jako studentský demo účet.

**Zapomenuté heslo** pošle odkaz. V plném režimu ho otevřeš v Mailpitu na http://localhost:8025 a na stránce **Nastavit nové heslo** ho uložíš. Přihlášený člověk mění heslo v postranním panelu přes **Změnit heslo**.

Odhlášení je v postranním panelu. Stránka, na kterou role nesmí, nepřesměruje jinam. Ukáže nadpis **Přístup není povolen** a větu „Pro tuto stránku nemáte oprávnění.“

## Co lze projít

**Přehled.** Pozdraví jménem a ukáže nadcházející akce, rezervace a přihlášky. Prázdný účet vidí „Zatím tu nic není“.

**Budovy a místnosti.** Seznam budov, filtr místností a detail s týdenním rozvrhem. Neověřené pokrytí neznamená, že je místnost volná. Rozvrh ze seedu je uložená ukázka. Až po synchronizaci v administraci jde o stažená data STAG.

**Najít místnost.** Organizátor, správce nebo administrátor zadá termín a kapacitu. Výsledek rozliší ověřeně volné místnosti od těch, jejichž rozvrh ještě nemáme. Samotný výběr termínu rezervaci nevytvoří.

**Akce.** Seznam ukáže akce, které účet smí číst. Organizátor nebo správce založí **Novou akci** ve čtyřech krocích: Detaily, Čas, Místnost, Souhrn. Vznikne koncept. **Zveřejnit a otevřít přihlášky** jde až s budoucí rezervací. Pořadatel může text upravit, přihlašování otevřít nebo uzavřít, nahrát náhledový obrázek JPG, PNG nebo WebP do 1 MB a napsat přihlášeným. Účastník se na zveřejněnou akci přihlásí. Když je kapacita plná, tlačítko je **Zařadit na čekací listinu**. **Odhlásit se** jde ze zveřejněné akce.

**Kalendář.** Měsíc nebo týden, filtr budovy, místnosti a vlastních položek. Kliknutí vede na detail akce.

**Schvalování rezervací.** Vidí ho správce prostor a administrátor. Jsou tu žádosti o místnosti, které schválení vyžadují. Ostatní místnosti systém potvrdí sám po kontrole dostupnosti. Tlačítka jsou **Schválit** a **Zamítnout**.

**Notifikace.** Zvonek v horní liště ukáže počet nepřečtených. Stránka je označí jednotlivě nebo všechny najednou.

**Historie změn.** Kdo není administrátor, vidí historii akcí, které sám pořádá, rezervací těchto akcí a přihlášek, které sám podal nebo které patří k jeho akci. Administrátor vidí všechny záznamy a u každého i technický zápis. Filtr je podle typu, původce a ID.

**Administrace.** Jen administrátor. Mění role účtů a spouští synchronizaci katalogu a rozvrhů STAG pro vybrané budovy a dny. Stav běhu je v **Poslední běhy**. Dokud synchronizace neproběhne, rozvrh zůstává ten ze seedu.

**AI asistent.** Tlačítko **AI asistent** je v horní liště vpravo a otevře panel. V ukázkovém režimu je nahoře upozornění, že odpovědi používají testovací data. V plném režimu čte API přihlášeného člověka. Bez dat dostupnost nepotvrdí. Zápis vznikne jen z potvrzené karty, a jen když je návrhový režim zapnutý.

## Když něco nejde

- Po `pnpm dev` se stránka nenačte: v adresáři projektu znovu spusť `pnpm install --frozen-lockfile` a ověř Node 24.
- Plný režim hlásí nedostupnou databázi: `docker compose ps` musí ukázat zdravý Postgres, potom znovu `pnpm db:deploy`.
- Hledání neukáže volnou místnost: mimo ověřené období seedu je rozvrh neověřený a systém ho nesmí prohlásit za volný. Živá data přijdou až synchronizací, ne seedem.
- Chat v plném režimu neodpoví: v druhém terminálu musí běžet `pnpm mcp:http` a v `apps/api/.env` musí být klíč modelu. Před prvním spuštěním MCP je potřeba `pnpm build`.
- Obnova hesla nedorazí do schránky: v plném režimu ji hledej v Mailpitu, ne v běžném e-mailu.
