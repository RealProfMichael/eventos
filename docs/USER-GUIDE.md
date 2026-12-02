# Uživatelská příručka EventOS

Příručka je pro člověka, který chce systém spustit a použít to, co už v aplikaci funguje. Vývojářské detaily jsou v [README](../README.md).

## Co systém dělá

EventOS plánuje univerzitní akce nad obsazeností místností z UHK STAG. Katalog, týdenní rozvrh místnosti, hledání volného termínu a kalendář jdou použít v prohlížeči. Vlastní akce, rezervace a přihlášky už má API; několik obrazovek na ně teprve čeká a v aplikaci se zobrazí jako plánované.

AI asistent umí číst. Rezervaci v chatu nevytvoří.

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

Otevři [http://localhost:5173](http://localhost:5173). Data jsou uložená ukázka, ne živý STAG. Obrazovka, která ještě není napojená, zůstane u plánu a nevolá tajně skutečné API.

### Skutečné API a databáze

Navíc potřebuješ Docker. `pnpm db:up` spustí jen Postgres, Mailpit a Adminer. API a web pořád běží na tvém počítači.

```powershell
pnpm setup:full
pnpm db:up
pnpm db:deploy
pnpm db:seed
pnpm dev:full
```

| Co                | Adresa                                                               |
| ----------------- | -------------------------------------------------------------------- |
| Aplikace          | http://localhost:5173                                                |
| API               | http://localhost:3000/api                                            |
| Popis API         | http://localhost:3000/api/docs                                       |
| Zachycené e-maily | http://localhost:8025                                                |
| Databáze          | http://localhost:8080, server `postgres`, uživatel i heslo `eventos` |

Seed nahraje demo účty, katalog a rozvrh části místností. Příkaz `pnpm db:reset` a `docker compose down -v` smažou data. Na databázi, ve které už něco máš, je nepoužívej.

Když je obsazený port 5432, uprav mapování v `docker-compose.yml` a stejný port dej do `DATABASE_URL`. Podrobnosti jsou v [infrastruktuře](05-infrastructure/docker.md).

## Přihlášení

Heslo všech demo účtů je `eventos123`.

| E-mail                    | Role            | Co v menu uvidí navíc       |
| ------------------------- | --------------- | --------------------------- |
| student@eventos.local     | člen            | katalog, kalendář, akce     |
| organizator@eventos.local | organizátor     | hledání místnosti, historii |
| spravce@eventos.local     | správce prostor | schvalování                 |
| admin@eventos.local       | administrátor   | administraci                |

Odhlášení je v horní liště. Obrazovka, na kterou smí jen některá role, ostatní přesměruje. Vlastní registrace v prohlížeči zatím není.

## Co lze projít

**Budovy a místnosti.** Seznam budov, filtr místností a detail s týdenním rozvrhem. Neověřené pokrytí neznamená, že je místnost volná.

**Najít místnost.** Organizátor nebo správce zadá termín a kapacitu. Výsledek rozliší ověřeně volné místnosti od těch, jejichž rozvrh ještě nemáme. Samotný výběr termínu rezervaci nevytvoří.

**Kalendář.** Měsíc nebo týden, filtr budovy, místnosti a vlastních položek. Kliknutí vede na detail akce.

**AI asistent.** Tlačítko v rohu otevře chat. V ukázkovém režimu je nahoře upozornění, že odpovědi používají testovací data. V plném režimu čte stejné API jako přihlášený člověk a potřebuje klíč modelu v `apps/api/.env`. Bez dat dostupnost nepotvrdí a rezervaci nezaloží.

## Co je v aplikaci zatím jen plán

Tyto položky menu otevřou popis připravované obrazovky, ne hotový formulář:

- Přehled
- Akce a vytvoření akce
- Schvalování
- Notifikace
- Historie změn
- Administrace

Odpovídající API u akcí, rezervací a přihlášek už na backendu je. Napojení obrazovek je v samostatných úkolech. Dokud nejsou sloučené, v prohlížeči je nezkoušej jako hotové.

## Když něco nejde

- Po `pnpm dev` se stránka nenačte: v adresáři projektu znovu spusť `pnpm install --frozen-lockfile` a ověř Node 24.
- Plný režim hlásí nedostupnou databázi: `docker compose ps` musí ukázat zdravý Postgres, potom znovu `pnpm db:deploy`.
- Hledání neukáže volnou místnost: mimo ověřené období seedu je rozvrh neověřený a systém ho nesmí prohlásit za volný.
- Chat v plném režimu neodpoví: zkontroluj klíč v `apps/api/.env` a že běží API. Ukázkový režim klíč nepotřebuje.
