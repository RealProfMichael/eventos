# 01 -- Business (Funkční design)

> Pracovní balíčky: **WP-D-01** (business popis) a **WP-D-02** (Big
> Picture).\
> Dokument popisuje navrhované cílové chování systému. Neznamená to, že
> jsou všechny uvedené funkce již implementované.

## 1. Problém

Pořádání univerzitních akcí, například workshopů, přednášek hostů,
hackathonů nebo schůzek studentských spolků, vyžaduje zjistit, která
místnost má dostatečnou kapacitu, kdy je dostupná a jaký výukový či jiný
provoz v ní probíhá. Informace jsou rozdělené mezi STAG, e-maily a
tabulky. Konflikty se tak mohou odhalit pozdě a změna času nebo
místnosti znamená opakovat velkou část plánování.

Dalším problémem je, že samotný rozvrh nestačí vždy k potvrzení
dostupnosti. Pokud jsou data zastaralá nebo pro dané období neověřená,
systém nesmí místnost automaticky označit jako volnou.

## 2. Navrhované řešení

**EventOS** je systém pro plánování a správu univerzitních akcí. Jeho
cílem je soustředit informace o prostorách, rezervacích, akcích a
účastnících do jednoho místa.

Systém má umožnit:

-   prohlížet budovy a místnosti včetně kapacity a údajů o obsazenosti
    získaných ze STAGu,
-   vyhledávat vhodnou místnost a kontrolovat kolize s rozvrhem,
    rezervacemi a blokacemi,
-   vytvářet a spravovat akce, rezervace a přihlášky účastníků,
-   schvalovat rezervace, spravovat čekací listinu a informovat
    uživatele o změnách,
-   evidovat historii změn a řešit situace, kdy se místnost stane
    nedostupnou,
-   využívat AI asistenta pro vyhledání možností a přípravu změn v
    přirozeném jazyce.

Všechny hlavní činnosti mají být dostupné také přes běžné uživatelské
rozhraní. AI není samostatná cesta, která by obcházela pravidla systému:
používá stejná oprávnění a u změn vyžaduje potvrzení uživatele.

STAG je zdrojem údajů o univerzitních prostorách a výuce. EventOS
spravuje vlastní akce, rezervace a přihlášky; nemění univerzitní rozvrh
ve STAGu.

## 3. Cílové skupiny a role

V prototypu vyžadují všechny obrazovky přihlášení. Oprávnění se ověřují
na straně API, nikoli pouze podle toho, která tlačítka jsou viditelná v
uživatelském rozhraní.

  -----------------------------------------------------------------------
  Role                                Odpovědnosti a hlavní potřeby
  ----------------------------------- -----------------------------------
  **MEMBER -- student / účastník**    Prohlížet dostupné akce,
                                      přihlašovat se na ně, spravovat
                                      vlastní přihlášky a notifikace.

  **ORGANIZER -- organizátor**        Vytvářet a měnit vlastní akce,
                                      žádat o rezervaci místnosti,
                                      spravovat účastníky a řešit změny
                                      nebo výpadky.

  **SPACE_MANAGER -- správce          Organizovat vlastní akce,
  prostor**                           rozhodovat o rezervacích,
                                      schvalovat nebo blokovat prostory a
                                      řešit provozní problémy. Nemá
                                      automaticky právo měnit obsah
                                      cizích akcí.

  **ADMIN -- administrátor**          Spravovat uživatele, role,
                                      synchronizaci se STAGem a všechny
                                      entity systému.
  -----------------------------------------------------------------------

### Příklady person

-   **Olga, organizátorka workshopu:** potřebuje rychle najít místnost
    odpovídající počtu účastníků, vytvořit akci a zvládnout změnu bez
    opakovaného ručního procházení rozvrhů.
-   **Stanislav, správce prostor:** potřebuje přehled žádostí čekajících
    na rozhodnutí, kontrolu konfliktů a seznam akcí zasažených blokací
    místnosti.
-   **Standa, student:** chce najít zajímavou akci a jasně vědět, zda má
    potvrzenou účast, nebo je na čekací listině.
-   **Adéla, administrátorka:** spravuje přístupy a kontroluje, zda
    synchronizace dat ze STAGu probíhá spolehlivě.

Jde o pracovní persony pro návrh systému, nikoli o výsledky doloženého
uživatelského výzkumu.

### Viditelnost akcí

-   **PUBLIC** znamená, že je akce dostupná všem přihlášeným členům
    systému.
-   **INTERNAL** znamená, že je dostupná organizátorovi, správci či
    administrátorovi a stávajícím účastníkům. Samotné zveřejnění ji
    nezařadí do obecného seznamu akcí.
-   **DRAFT** vidí vlastník a administrátor. Správce prostor vidí pouze
    údaje nutné pro rozhodnutí o rezervaci.
-   Zrušená akce zůstává dostupná vlastníkovi, administrátorovi a
    dosavadním účastníkům, aby si mohli přečíst výsledek a upozornění.

Anonymní veřejný portál není součástí základního prototypu, jde o možné
budoucí rozšíření.

## 4. Hlavní procesy

### 4.1 Vyhledání a rezervace místnosti

1.  Organizátor zadá požadovaný čas, počet účastníků a další požadavky.
2.  EventOS ověří, zda jsou data o rozvrhu pro danou místnost a období
    dostatečně aktuální.
3.  Systém zkontroluje kolize s výukou, blokacemi a dalšími aktivními
    rezervacemi.
4.  Bezkonfliktní žádost se buď potvrdí, nebo přejde do stavu čekajícího
    na schválení podle pravidel daného prostoru.
5.  Správce při schvalování kontroluje dostupnost a konflikty znovu.

Pokud systém nemá ověřená data, nesmí místnost označit za volnou. Má
vrátit srozumitelnou informaci, že dostupnost nelze ověřit, a uvést
důvod. Neověřená data nesmí být zaměněna za volný prostor.

### 4.2 Vytvoření a zveřejnění akce

1.  Organizátor vytvoří akci ve stavu **DRAFT**.
2.  Požádá o rezervaci místnosti a případně vyčká na schválení.
3.  Akci lze zveřejnit až tehdy, když má jednu potvrzenou rezervaci,
    aktivní místnost, ověřený rozvrh a bezkonfliktní interval.
4.  Účastníci se mohou přihlašovat na budoucí zveřejněnou akci, pokud je
    přihlašování otevřené a mají oprávnění ji zobrazit.
5.  Při naplnění kapacity systém zařadí další zájemce na čekací listinu.

Základní scénář počítá s nejvýše jednou aktivní rezervací na akci.
Vícedenní akce a akce s více prostory nejsou součástí první
implementace.

### 4.3 Výpadek nebo blokace místnosti

Blokace místnosti může vzniknout například kvůli poruše a může zasáhnout
i již existující rezervaci. V takovém případě má systém:

1.  zachovat dohledatelnost dotčených rezervací,
2.  uzavřít přihlašování na zasažené akce,
3.  upozornit organizátora a poskytnout mu důvod problému,
4.  umožnit organizátorovi hledat alternativní místnost nebo změnit plán
    akce.

Po odstranění blokace se přihlašování ani stav akce neobnoví
automaticky. Organizátor musí situaci znovu ověřit a stav obnovit.

### 4.4 Návrh změny pomocí AI

1.  Uživatel popíše požadavek přirozeným jazykem.
2.  AI načte dostupné informace a připraví návrh konkrétní akce.
3.  EventOS zobrazí přesný rozsah změny, včetně místnosti, času v českém
    časovém pásmu a případných upozornění.
4.  Uživatel návrh potvrdí nebo zruší.
5.  Při potvrzení EventOS znovu ověří aktuální oprávnění, platnost
    návrhu a konflikty. Teprve poté změnu provede.

Návrh AI sám o sobě nic nerezervuje a není příslibem dostupnosti. Pokud
je návrh zastaralý nebo mezitím vznikne konflikt, systém změnu neprovede
a nabídne nové řešení. Externí AI/MCP klient používá stejná oprávnění a
nemůže obejít potvrzení přímým zápisem.

## 5. Přínosy a jejich ověření

Očekávané přínosy jsou zatím **navržené cíle, nikoli změřené výsledky**:

-   zkrátit čas potřebný k naplánování jednoduché akce,
-   předcházet dvojímu přidělení stejného prostoru ve stejném čase,
-   srozumitelně upozorňovat na neověřenou dostupnost nebo provozní
    výpadek,
-   usnadnit organizátorovi nalezení alternativy při změně podmínek,
-   umožnit provést stejný úkol ručně i pomocí AI asistenta.

Jako jeden z návrhů k ověření lze použít cíl naplánovat jednoduchou akci
do tří minut. Tento limit zatím není ověřený. Při vyhodnocení je vhodné
porovnat ruční a AI postup nad stejným zadáním, zaznamenat čas, chyby a
případy, kdy úkol nebylo možné dokončit. Samotný počet použitých modelů
nebo nástrojů není důkazem přínosu.

## 6. Big Picture -- kontext systému

EventOS propojuje uživatele, univerzitní data a vlastní správu akcí.
Data mají dva hlavní zdroje:

-   **UHK STAG API:** zdroj informací o univerzitních budovách,
    místnostech a rozvrzích. Jejich použitelnost závisí na ověřeném
    období a aktuálnosti synchronizace.
-   **EventOS:** ukládá vlastní akce, rezervace, přihlášky, historii
    změn a notifikace.

AI asistent komunikuje s EventOS přes jeho nástroje a podléhá stejným
oprávněním jako běžné uživatelské rozhraní. E-mail slouží k doručování
oznámení. Pokud jsou data STAGu zastaralá nebo jejich pokrytí není
ověřené, systém nesmí tvrdit, že je místnost volná.

``` mermaid
flowchart LR
    ORG[Organizátor] --> UI[EventOS]
    SPR[Správce prostor] --> UI
    STU[Student] --> UI
    ADM[Administrátor] --> UI

    UI <-->|budovy, místnosti, rozvrhy| STAG[UHK STAG API]
    UI <-->|návrhy a nástroje se stejnými oprávněními| AI[AI asistent / MCP klient]
    UI -->|notifikace po provedení změny| MAIL[E-mail]

    UI --> DB[(Akce, rezervace, přihlášky, audit)]
```

## 7. Co má být ověřeno při konzultaci

Tento dokument je výchozí návrh funkčního řešení. Předpoklady o
potřebách uživatelů zatím nejsou doložené uživatelským výzkumem. Při
konzultaci je vhodné ověřit zejména:

-   zda popsaný problém odpovídá skutečnému postupu organizátorů a
    správců prostor,
-   které scénáře mají pro první verzi nejvyšší prioritu,
-   jaká pravidla schvalování a dostupnosti jsou pro univerzitu
    nezbytná,
-   jak bude měřen přínos ručního a AI postupu,
-   zda kontextový diagram vystihuje dohodnuté hranice systému a jeho
    napojení na STAG.

Technické detaily, jako jsou ukládání času v UTC, transakční zpracování,
zámky při souběžných rezervacích, auditní záznamy nebo opakování
neúspěšných notifikací, patří do navazující technické specifikace a
implementace. V tomto dokumentu jsou uvedeny pouze jejich dopady na
chování, které má uživatel poznat.
