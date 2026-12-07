# Živé rozvrhy STAG (WP-I-03)

**I-03 / [#77](https://github.com/RealProfMichael/eventos/pull/77) je od 3. 11. 2026 přijatý v masteru, stejně jako závislosti [#75](https://github.com/RealProfMichael/eventos/pull/75) a [#76](https://github.com/RealProfMichael/eventos/pull/76).** Automatické spouštění a evidence běhů jsou navazující I-04 / #78 a mají vlastní review. Lokální ukázka používá konkrétní ověřenou revizi a samostatnou DB.

Říjnové intervaly níže jsou historické příklady včetně změny času. Pro tvrzení o současné dostupnosti je nutný čerstvý import požadovaného období; starší úspěšná ukázka je nedokládá.

## Náhled a zápis

```sh
pnpm build
pnpm stag:schedule -- --building J --room J8 --from 2026-10-20 --to 2026-10-27
```

Náhled nepotřebuje databázi a nic neukládá. Datum je pražská půlnoc, `--to` je výlučný konec; ukázkový interval zahrnuje změnu času. Maximální rozsah jednoho importu je 92 × 24 hodin. Pro zápis nejprve připrav vlastní databázi, aplikuj migrace a načti [živý katalog](STAG-CATALOG.md):

```sh
pnpm db:deploy
pnpm db:generate
pnpm stag:catalog -- --buildings J --apply
pnpm stag:schedule -- --building J --room J8 --from 2026-10-20 --to 2026-10-27 --apply
```

`--apply` vyžaduje `DATABASE_URL` v prostředí nebo `apps/api/.env`. CLI přepíše rozvrh **pouze vybrané místnosti**. Ostatní místnosti, vlastní rezervace, akce a lokální blokace zachová. Seed se během plánování/importu nepouští. Automatické spouštění, admin endpointy a `SyncRun` jsou I-04; veřejný endpoint se zde nepřidává.

## Co znamená LIVE

Importer vyžaduje čerstvý STAG katalog (nejvýše 24 hodin), aktivní místnost a jednoznačnou externí identitu. LOCAL prostor, neaktivní prostor či alias odmítne. HTTP čtení a validace všech položek proběhnou **před** databázovou transakcí.

Pod stejným `room:<id>` zámkem jako další zápisové služby znovu načte katalog. Pokud se mezitím změnil, vrátí `CATALOG_CHANGED`; nový katalog nelze spojit se starým HTTP dotazem. Starší LIVE snapshot nesmí přepsat novější (`STALE_SNAPSHOT`).

Jedna transakce nahradí výskyty v požadovaném okně, aktualizuje zdrojové položky podle `sourceKey` a uloží hranice a skutečný čas stažení do `RoomScheduleCoverage`. LIVE úseky mimo okno zůstanou uložené. Při změně identity místnosti se její pokrytí zneplatní společně s katalogem. Chyba transakci vrátí a neobnoví čerstvost.

Každý úspěšně načtený rozsah má vlastní UTC hranice a čerstvost 24 hodin. Delší období lze načíst po částech. Dostupnost lze ověřit přes několik navazujících čerstvých úseků, pokud společně pokrývají celý požadovaný čas. Mezery a zastaralé úseky zůstávají neověřené. Úspěšná prázdná odpověď/204 může potvrdit prázdný rozvrh. Dostupnost zohledňuje také rezervace EventOS, provozní blokace, kapacitu, aktivitu a platnost místnosti. Rezervace se ukládají do EventOS.

## Proč datumový dotaz

Roční dotaz může vynechat dlouhodobou rezervaci vedenou pod jiným akademickým rokem. Uložená reálná data obsahují rezervace `rok=2025` v podzimu 2026. Podle [oficiální dokumentace STAG](https://stag-ws.zcu.cz/ws/web?addr=%2Fservices%2Frest2%2Frozvrhy&pp_locale=cs&pp_page=serviceList&pp_reqType=render&selectedTyp=REST) režim `datumOd/datumDo` vrací všechna konání v období a ignoruje rok/semestr. I-03 proto používá `getRoomScheduleWindow`, inclusive pražské datumy ve formátu `DD.MM.YYYY` a všechny zdroje obsazenosti (`vsechnyAkce=true`, `jenRozvrhoveAkce=false`, `jenBudouciAkce=false`). Poslední den odvodí od výlučného konce minus 1 ms. Z výsledku se vyberou výskyty překrývající požadovaný interval; jejich skutečné časové hranice zůstávají celé.

Dosavadní roční `stag:probe` zůstává diagnostický. **Jeho výsledek sám nedokazuje dostupnost.**

## Společná materializace

Fixture i LIVE používají `planRoomSchedule` a `replaceRoomSchedule`. Podporují druhy akcí R/J/Z/G/B/K, chybějící externí ID nebo semestr, explicitní `datum`, jednorázové J s `datumOd=datumDo`, týdenní pravidla K/S/L a změny pražského času. Neznámý druh, opakování, výjimka, neplatný čas nebo duplicita identity zastaví import.

`nekonaSe` není jen boolean. Hodnota ano/true/1 ruší celou položku; datované `Nekoná se`/`Odpadá` ruší pouze konkrétní datum. `Koná se` výslovně ponechá nebo doplní konání. Text důvodu může obsahovat čárky a závorky; parser kontroluje celou hodnotu. U již konkrétního `datum` se další týdny znovu nerozbalují. Neexistující nebo dvojznačný pražský čas nelze bez další informace bezpečně převést a import se odmítne.

Oprava výjimek snížila počet výskytů ve stávajícím offline seedu z 2710 na 2667; všech 382 zdrojových položek a původní demo rezervace zůstává zachováno. Nejde o ztrátu výuky: odstraněny jsou zrušené konkrétní termíny.

## Ověření

`pnpm check` zahrnuje regresní fixture data, výjimky i datumový HTTP kontrakt. `pnpm test:integration` používá skutečný PostgreSQL a lokální STAG HTTP server: B blokace a předchozí rok, opakování, prázdný i zúžený interval, odmítnutí změněného katalogu/aliasů/staršího snapshotu, souběh a skutečnou chybu databáze až při závěrečném zápisu pokrytí. Přes skutečné API ověřuje LIVE obsazenost, konflikty, vypršení čerstvosti i zachování rezervací a lokálních blokací. CI nepotřebuje veřejný STAG.
