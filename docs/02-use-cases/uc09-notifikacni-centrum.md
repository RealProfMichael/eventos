# UC9 – Notifikační centrum

**Aktér:** všichni přihlášení; organizátor navíc posílá zprávy účastníkům **Priorita:** střední
**Předpoklady:** uživatel je přihlášen. Každý čte a spravuje **pouze vlastní** zprávy.
**Výsledek:** uživatel přečetl důležité změny; organizátor informoval účastníky.

## Hlavní scénář

1. V hlavičce je zvonek s **počtem nepřečtených** notifikací.
2. Uživatel otevře `/notifications` a vidí své zprávy (nejnovější nahoře) s typem, časem v pražském čase a odkazem na související akci či rezervaci.
3. Zprávu označí jako přečtenou, nebo použije **Označit vše jako přečtené** (`read` / `read-all`). Počet u zvonku se aktualizuje.
4. Zprávy vznikají po commitu změny z typovaných doménových událostí, např. schválení nebo zamítnutí rezervace, změna rezervace, výpadek místnosti zasahující akci, zrušení akce.
5. Důležité zprávy se navíc odešlou e-mailem (v lokálním prostředí do Mailpitu).
6. **Organizátor** může navíc otevřít svou akci a poslat účastníkům **vlastní zprávu** (`/events/:id/notify`). Je to volitelná, explicitní akce. Nenahrazuje automatická systémová upozornění z kroku 4 a není podmínkou jejich vzniku.

## Alternativní scénáře / výjimky

- 3a. Označení přečtení selže → viditelná chyba, počet nepřečtených se nesníží, dokud server nepotvrdí.
- 5a. **SMTP selže** → databázová změna se **nevrací zpět** a in-app zpráva zůstane uložená; doručení e-mailu se opakuje. Systém nikdy nevrátí úspěch, pokud se zpráva neuložila.
- 5b. Proces spadne po commitu → paměťový event bus sám doručení nezaručuje; B-23 musí vyřešit perzistenci a opakování doručení, než ho lze označit za hotové.
- 6a. Akce nemá žádné účastníky → UI zprávu neodešle a vysvětlí proč.
- 6b. Uživatel není vlastníkem akce (ani admin) nebo už nemá aktuální roli oprávněnou organizovat → 403.
- \*a. Zprávy se nesmí duplikovat (opakovaný pokus nebo opakovaná událost nevytvoří druhou zprávu).
- \*b. Cizí notifikaci nelze číst ani označit; požadavek na cizí zprávu vrací 403/404.
- \*c. Prázdný stav: „Žádné zprávy“.

## AI ekvivalent

Čtení vlastních zpráv je možné jen přes UI. Vlastní zprávu účastníkům řeší `notify_attendees` jako **samostatný potvrzovaný návrh** (A-23); obsah, příjemci a počet jsou v návrhu přesně vidět a odesílá se až po potvrzení. Automatická systémová upozornění z kroku 4 AI nevytváří a nepotvrzuje ([UC7](uc07-ai-asistent.md), [UC5](uc05-zmena-rezervace-a-alternativy.md)).

## Wireframe

```text
┌ Hlavička ───────────────────────────────────────────────── 🔔 3  [Účet ▾] ─┐
└─────────────────────────────────────────────────────────────────────────────┘
┌ /notifications ────────────────────────────────────────────────────────────┐
│ Notifikace                                    [ Označit vše jako přečtené ] │
├─────────────────────────────────────────────────────────────────────────────┤
│ ● Rezervace schválena – Úvod do Gitu               21. 10. 2026 09:10       │
│ ● Výpadek J2 – vyžaduje změnu (Hackathon)          20. 10. 2026 16:40  →    │
│ ○ Akce zrušena – Schůzka spolku                    19. 10. 2026 11:02       │
├─────────────────────────────────────────────────────────────────────────────┤
│ ● nepřečteno   ○ přečteno                                                   │
└─────────────────────────────────────────────────────────────────────────────┘
Organizátor na /events/42:  [ Napsat účastníkům… ]
```

Textový návrh; po realizaci FE-22 ho nahradí screenshot.

## Dotčené API / pracovní balíčky

`GET` seznam vlastních notifikací · `read` / `read-all` · `POST /events/:id/notify` · e-mail přes Mailpit · typované události po commitu (`reservation.approved`, `reservation.rejected`, `reservation.changed`, `room.blocked`) · B-23, FE-01 (zvonek), FE-22 · AI: A-23 (`notify_attendees`)
