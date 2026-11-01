# Code review v EventOS

Tento návod rozvádí postup z [CONTRIBUTING](../CONTRIBUTING.md). Platí pro
kontrolu PR do `master`; stejné otázky použije autor při kontrole před odesláním.
CR znamená kontrolu změn v kódu a jejich chování.

## Kdo kontroluje a schvaluje

- Autor připraví změnu, ověření a popis; zapracuje připomínky.
- Kolega provede nezávislé review. Autor si vlastní PR neschvaluje.
- Vedoucí nebo pověřený člen provede squash merge po review a zeleném CI.
- `CODEOWNERS` určuje doporučeného reviewera, samotné přiřazení není schválení.
  Omezení ochrany větve je popsáno v CONTRIBUTING; tým dodržuje proces ručně.
- Kontrola s pomocí AI a kontrola vlastní implementace mohou odhalit chyby,
  ale nenahrazují review kolegou. V zápisu výslovně uvést, o kterou jde.

## Postup autora

1. Uveď Issue a rozsah: `Refs #číslo` pro mezikrok, `Closes #číslo` až při
   dokončení celého balíčku. Přiznej nedokončenou integraci a závislosti.
2. Zkontroluj celý diff proti cílové větvi včetně nových souborů. Odstraň
   nesouvisející změny, tajné údaje a náhodné generované soubory.
3. Popiš konkrétní scénář před/po změně, jak ho ověřit, co prošlo a omezení.
4. Spusť `pnpm check` a relevantní integrace podle CONTRIBUTING. Pro testování
   DB používej výhradně oddělenou databázi přes `TEST_DATABASE_URL` končící `_test`.
5. Propoj změněný kontrakt s backendem, frontendem, mockem a Swaggerem. Sdílené
   zásahy koordinuj v Issue podle CONTRIBUTING ještě před změnou.
6. Pokud chceš zpětnou vazbu na nehotový díl, otevři draft a napiš, co má být
   předmětem kontroly. Draft nedokládá dokončení celého balíčku.

## Postup reviewera

1. Přečti zadání Issue, PR popis a související doménová pravidla. Zapiš SHA
   kontrolované revize a cílovou větev, aby byl rozsah kontroly dohledatelný.
2. Projdi diff i okolní služby, shared schémata, klienty a testy, kterých se
   změna dotýká. Nespokoj se jen se zelenými testy nebo popisem autora.
3. Ověř hlavní scénář a přiměřený negativní či hraniční případ. Uveď vlastní
   spuštěné kontroly odděleně od převzatých výsledků CI nebo tvrzení autora.
4. Zapiš reprodukovatelné nálezy podle závažnosti. Ke každému uveď soubor a
   řádek, spouštěcí situaci, důsledek a očekávané chování. Nenavrhuj změnu jen
   kvůli osobnímu vkusu, pokud projekt už má konzistentní vzor.
5. Při chybě nebo chybějícím ověření potřebném pro daný rozsah použij
   `Request changes`. Nezávazné poznámky patří do `Comment`; `Approve` dává
   nezávislý kolega po vyřešení blokujících nálezů.
6. Po opravném commitu ověř opravu a dopad nového diffu. Před merge musí review
   i úspěšné kontroly odpovídat výsledné revizi; starší schválení nedokládá
   kontrolu dodatečných změn.

## Co ověřovat podle typu změny

| Oblast           | Kontrolní otázky                                                                                                                       |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Rozsah           | Splňuje změna uvedenou část Issue? Je mezikrok jasně odlišen od dokončeného balíčku?                                                   |
| Architektura     | Controller přijímá požadavek, service řeší doménu, module skládá závislosti? Znovu používá UI i AI stejná pravidla?                    |
| Typy a kontrakty | Zůstává TypeScript strict? Je neověřený JSON validovaný Zodem? Souhlasí kontrakt, Swagger, mock a klient?                              |
| Oprávnění        | Odkud pochází identita a aktuální role? Zůstává cizí koncept, návrh a historie skrytá? Je ověřen zákaz přístupu?                       |
| Databáze         | Jsou změna, audit a stav ve správné transakci? Je řešen souběh a opakování? Zůstávají použité migrace beze změny?                      |
| Čas a dostupnost | UTC proti Europe/Prague, interval `[začátek, konec)`, obě změny času, aktuální clock a ověřené coverage?                               |
| AI a MCP         | Token patří danému požadavku? Klíč je jen v backendu? Návrh nic nezmění, confirm je idempotentní? Mají volání limity, abort a cleanup? |
| Frontend         | Loading, prázdný stav, chyba, nedostatečná práva, klávesnice a mobil? Nezobrazuje se neověřený obsah jako HTML?                        |
| Testy            | Ověřují skutečný požadavek a regresi včetně selhání? Je mock odlišen od skutečné API/DB integrace a živého modelu?                     |
| Provoz           | Neuniká klíč, token ani osobní data do logu? Je popsána konfigurace, omezení a chování při chybě?                                      |

Checklist přizpůsob rozsahu. U čisté časové funkce není důvod vyžadovat novou
DB integraci; u transakční rezervace samotný mock souběh neprokáže. Nepřidávej
testy, které pouze kopírují implementaci, ani testy pro jednoduchý textový detail.

## Závažnost a podoba nálezu

| Označení      | Význam                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------- |
| P0 — kritické | Bezprostřední závažné ohrožení dat nebo systému; řešit ihned.                             |
| P1 — vysoké   | Porušení oprávnění, integrity dat nebo zásadně rozbitý hlavní scénář; opravit před merge. |
| P2 — běžné    | Reprodukovatelná funkční chyba v podporovaném scénáři; opravit před merge.                |
| P3 — nízké    | Menší problém nebo doporučení; jasně odlišit od důvodu k blokování.                       |

Příklad: `[P2] soubor.ts:42 — při dvojím confirm vzniknou dvě rezervace.`
Pak popiš minimální reprodukci, dopad a očekávání, že změna proběhne jen jednou.
Hypotézu označ jako neověřenou otázku; nevydávej ji za prokázanou chybu.

## Šablona výsledku review

```text
PR / Issue:
Kontrolovaná revize (SHA), cílová větev:
Typ kontroly: nezávislé review / kontrola vlastní implementace s pomocí AI
Rozsah:

Nálezy (od nejzávažnějšího):
- [P...] soubor:řádek — situace, důsledek, očekávané chování
  nebo: V kontrolovaném rozsahu nenalezeny blokující chyby.

Ověření:
- Vlastní příkazy a výsledky:
- Převzaté výsledky CI (odkaz a SHA):

Omezení a neověřené části:
Verdikt: Request changes / Comment / Approve
```

Zápis patří primárně k příslušnému PR na GitHubu. `Comment` z kontroly vlastní
implementace není schválení; merge nadále vyžaduje kolegu a zelené CI.
