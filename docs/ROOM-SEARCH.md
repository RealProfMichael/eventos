# Hledání místnosti a navazující vývoj

Implementace B-10/B-11/FE-10/FE-04/Q-01 je připravená k review. Funguje s mock daty i skutečným API a PostgreSQL. Termíny dalších fází zůstávají v [roadmapě](ROADMAP.md).

![Vyhledávání nad skutečným lokálním API a uloženým rozvrhem UHK, 14. 10. 2026](images/room-search.png)

## Co si vyzkoušet

1. Přihlas se jako organizátor, správce nebo administrátor a otevři **Najít místnost**. Datum a čas zadáváš vždy pro Prahu, i když má počítač jiné časové pásmo.
2. Zadej okno, délku a počet účastníků. Budova, typ a vybavení jsou volitelné. Vybavení odděluj čárkou a používej názvy nabídnuté z katalogu. Prázdná délka požaduje volno po celé okno.
3. Výsledky uvádějí zdroj a pokrytí rozvrhu, kapacitu, obsazenost a volné úseky. Neověřené místnosti se mezi volné možnosti nikdy nezařadí; souhrn ukáže jejich počet. Žádná vyhovující místnost, obsazenost a chybějící data mají odlišné vysvětlení.
4. Vyber volný úsek a případně uprav začátek. Délka akce i počet účastníků se zachovají. **Vybrat a pokračovat** znovu ověří konflikty a předá termín na stránku budoucího průvodce. Zatím nevytváří akci ani rezervaci.
5. Název místnosti otevře detail s týdenní časovou osou. Týdny lze přepínat. Organizátor/správce/admin zde ověří i vlastní interval; běžný člen vidí detail a obsazenost bez plánovacího formuláře.

V mock režimu zkus 15. 10. 2026, 13:00–16:00 Praha, délku 60 minut a 50 účastníků. J3 má výuku do 14:00 a následně volno do 16:00: začátek 14:30 projde, 15:30 s hodinovou délkou se odmítne. Budova A má neověřený rozvrh. Požadavek na 500 lidí nemá vhodnou místnost. Mock období je záměrně fixní září 2026 až leden 2027.

Ve skutečném lokálním režimu zkus budovu J s datem v období fixture, například 18. 11. 2026. Rozvrhy jsou uložená skutečná data, nikoli živá synchronizace. Demo Hackathon v J1 18:00–21:00 Praha musí v detailu figurovat jako vlastní rezervace vedle výuky. Místnost mimo osm importovaných rozvrhů má neověřené pokrytí.

## Pravidla pro další autory

- Jeden interval je `[start,end)`: akce začínající přesně na konci jiné nekoliduje. PENDING i CONFIRMED blokují, CANCELLED/REJECTED neblokují. Rozvrh, rezervace a blokace používají stejný dávkový čtecí helper.
- Pokrytí musí zahrnout celé okno. LIVE je aktuální nejvýše 24 hodin od úspěšného importu a nesmí mít budoucí čas synchronizace. FIXTURE je použitelný v uloženém období a musí být viditelně označený. Samotná prázdná obsazenost nepotvrzuje volno.
- Kapacita, aktivní stav, budova, typ a všechna požadovaná vybavení jsou tvrdé filtry. Následuje skóre 0–100: 75 bodů za poměr požadované a skutečné kapacity a až 25 za nejdřívější začátek. Shody se řadí podle kapacity, začátku, budovy, kódu a ID. Skóre je pořadí vhodnosti, nikoli pravděpodobnost dostupnosti.
- API i mock používají `packages/shared/src/availability-rules.ts`. API čte data v transakci RepeatableRead a soukromé názvy nahrazuje obecným označením. [Smlouvy API](API.md) popisují nový obal `{items, summary}` a HTTP 200.
- `parsePragueInput`/`toPragueInput` řeší čas Praha nezávisle na systému a zachovají přesnost hranic. Neexistující nebo dvojznačný čas při změně hodin se odmítne s vysvětlením. Týdenní přehled používá kalendářní dny, nikoli pevně 168 hodin.
- FE-11 převezme `RoomSelection` z router state. Jde pouze o předvyplnění; při obnovení stránky může chybět. Před zápisem B-13/B-20 ověří práva, výsledný interval i dostupnost uvnitř stejné transakce pod event/room zámky. Použije `AvailabilityService.check(input, actor, tx)`, žádné dřívější `ok=true` ze stránky není oprávněním k zápisu.
- `ignoreReservationId` není libovolný filtr: API ověří vlastnictví nebo admina. Cizí a chybějící ID mají stejnou 404. Mock přesuny nepředstírá, dokud nemá skutečný model vlastních rezervací.

## Ověření

`pnpm check` zahrnuje unit testy času, mezer, filtrů, řazení, pokrytí, konfliktů, výběru termínu a mock kontraktu. `pnpm test:integration` s izolovanou `_test` databází navíc prověří skutečné SQL/HTTP, soukromí, oprávnění, ignorování vlastní rezervace a kontrolu ve společné zamčené transakci. Postup spuštění je v [infrastruktuře](05-infrastructure/README.md#integrační-testy).

Při změně UI ručně ověř i upravený začátek, příliš dlouhou akci, konflikt z detailu, chybějící pokrytí, prázdný výsledek a menší obrazovku. Dokončení zápisů, AI a živého STAG tímto balíčkem není deklarováno.
