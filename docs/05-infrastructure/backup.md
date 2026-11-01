# Zálohy a obnova

> **Stav: návrh.** V repozitáři žádné zálohování není. Dokument navrhuje strategii a postup ověření. Příkazy níže nebyly při psaní dokumentace spuštěny; autor PR je před slučováním vyzkouší na lokální databázi.

## 1. Co zálohovat

| Data                                                                                 | Zálohovat?        | Poznámka                                                     |
| ------------------------------------------------------------------------------------ | ----------------- | ------------------------------------------------------------ |
| Uživatelé, akce, rezervace, přihlášky, blokace                                       | **ano, nezbytné** | nelze je znovu získat odjinud                                |
| Historie změn (`AuditLog`), notifikace, AI návrhy                                    | **ano**           | audit je doklad o změnách                                    |
| Katalog a rozvrhy ze STAG (`Building`, `Room`, `ScheduleSlot`, `ScheduleOccurrence`) | součástí dumpu    | **obnovitelné synchronizací**, ale ne okamžitě (viz sekce 4) |
| `SyncRun` (diagnostika)                                                              | součástí dumpu    | nízká důležitost                                             |
| Zdrojové kódy, migrace, `fixtures/stag`                                              | v gitu            | zálohou je repozitář                                         |
| Tajné hodnoty (`.env`)                                                               | **ne do gitu**    | uchovávat ve správci tajemství                               |
| Mailpit                                                                              | ne                | zprávy jsou jen vývojové a nejsou trvalé                     |

**Lokální vývojová databáze se nezálohuje.** Demo data se obnoví příkazy `pnpm db:deploy` a `pnpm db:seed`. Zálohy mají smysl až pro databázi se skutečnými daty.

## 2. Navržená strategie (k odsouhlasení)

| Prvek                  | Návrh                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------- |
| Metoda                 | logická záloha `pg_dump` ve formátu `-Fc` (komprimovaný, obnova přes `pg_restore`)                   |
| Četnost                | denně a **vždy před nasazením, které mění schéma**                                                   |
| Uchování               | např. 7 denních a 4 týdenní zálohy; přesné hodnoty zvolí tým podle provozu                           |
| Umístění               | mimo server s databází; zašifrované a přístupné jen správcům                                         |
| Cíl obnovy (RPO / RTO) | hodnoty zvolí tým; při denní záloze je nejhorší ztráta jeden den dat                                 |
| U spravované databáze  | využít zálohy a obnovu k bodu v čase, které nabízí poskytovatel (viz [deployment.md](deployment.md)) |
| Ověření                | zálohu **vždy zkusit obnovit** do oddělené databáze (sekce 3), nezálohovat naslepo                   |

## 3. Postup (lokální Docker, návrh)

Příkazy používají `docker compose exec`, aby nezáleželo na názvu kontejneru, a vyhýbají se přesměrování binárního výstupu (ve Windows PowerShellu může poškodit soubor).

**Záloha:**

```powershell
docker compose exec postgres pg_dump -U eventos -Fc -f /tmp/eventos.dump eventos
docker compose cp postgres:/tmp/eventos.dump ./eventos-$(Get-Date -Format yyyyMMdd).dump
```

**Obnova do nové, prázdné databáze** (nepřepisuje stávající):

```powershell
docker compose cp ./eventos-20261026.dump postgres:/tmp/eventos.dump
docker compose exec postgres createdb -U eventos eventos_restore
docker compose exec postgres pg_restore -U eventos -d eventos_restore --no-owner /tmp/eventos.dump
```

**Ověření obnovy:**

1. Zkontroluj, že počty záznamů v hlavních tabulkách odpovídají zdroji (`User`, `Event`, `Reservation`, `Registration`, `AuditLog`, `Room`), např. v Adminer nebo přes `psql`.
2. Zkontroluj existenci vylučovacího omezení `Reservation_no_active_overlap` (jeho obnova vyžaduje rozšíření `btree_gist`).
3. Spusť API nad obnovenou databází (`DATABASE_URL` na `eventos_restore`) a přihlas se.
4. Po úspěšném ověření obnovenou databázi odstraň.

Obnova **přímo do produkční databáze** přepíše data a dělá se jen vědomě a po záloze aktuálního stavu.

## 4. Specifika EventOS po obnově

- **Pokrytí rozvrhu zestárne.** Starší záloha obsahuje starší `scheduleSyncedAt`. Data LIVE starší 24 hodin jsou neověřená, takže hledání i rezervace vrací `UNVERIFIED_SCHEDULE`, dokud neproběhne synchronizace STAG (ruční nebo plánovaná, UC10). Po obnově proto spusť synchronizaci.
- **Rezervace vytvořené po záloze se ztratí.** Pokud už byly uživatelům odeslány notifikace nebo e-maily, mohou odkazovat na neexistující záznamy. Po větší obnově je vhodné uživatele informovat.
- **Platnost AI návrhů** (10 minut) po obnově vypršela; nevykonané návrhy se nesmí potvrzovat.
- **Migrace:** záloha z jiné verze schématu se obnoví s tímto schématem. Po obnově spusť `pnpm db:deploy`, který doplní chybějící migrace. Migrace se nikdy nevracejí zpět.

## 5. Zálohy a Git

Záložní soubory obsahují osobní údaje a hashe hesel, proto se **nesmějí dostat do repozitáře**. `.gitignore` aktuálně vzory pro ně neobsahuje; navrhuje se přidat například:

```gitignore
*.dump
backups/
```
