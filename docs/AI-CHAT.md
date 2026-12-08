# Webový chat — WP-A-12 / #35

Po přihlášení otevři tlačítko **AI asistent** v horní liště. Napiš například
„Jaké máme budovy?“ a odešli Enterem nebo tlačítkem Odeslat. Shift+Enter vloží
nový řádek. Odpověď přichází postupně; dokončené nástroje mají rozbalitelné
výsledky. Karty místností odkazují do existujícího detailu.

## Spuštění

Pro skutečný model použij [postup backendu](AI-AGENT.md): Node.js 24, lokální
databázi a backend `.env` s klíčem, sestavený projekt, `pnpm dev:full` a v druhém
terminálu `pnpm mcp:http`. Otevři http://localhost:5173 a přihlas se lokálním
účtem, například `organizator@eventos.local` / `eventos123`. Webový klient používá
token tohoto přihlášení. Klíč modelu se do webu ani jeho konfigurace nedává.

Pro vývoj bez backendu spusť `pnpm setup:mock` a `pnpm dev`. Panel výslovně
označuje ukázkový režim. Mock posílá postupné smluvené události s testovacími
budovami; nesimuluje rozhodování modelu a nikdy nepřechází na skutečnou AI.

## Ovládání a hranice

- Zastavit přeruší síťový požadavek. Částečný text zůstane označený jako neúplný.
- Nový rozhovor přeruší dosavadní požadavek a vymaže místní zobrazení i ID.
- Zavření panelu nebo odhlášení přeruší požadavek a zahodí místní rozhovor.
  Po znovuotevření vznikne nový; přepnutí účtu nepřenáší cizí zprávy.
  Backendové záznamy přirozeně expirují podle limitů A-11; zavření panelu není
  požadavek na jejich okamžité smazání ze serveru.
- Panel uchovává nejvýše 24 zpráv. Text ani ID neukládá do localStorage;
  používá pouze existující token úložiště aplikace.
- Escape panel zavře. Fokus se při otevření nastaví do zprávy a po zavření
  vrátí na tlačítko asistenta. Na mobilní šířce je panel přes celou obrazovku,
  na široké obrazovce vedle obsahu. Při čtení starších zpráv neskáče automaticky
  na konec; po odeslání vlastní zprávy sledování konce pokračuje.
- Katalog není potvrzené volno. Karty dostupnosti používají shared coverage
  a existující `CoverageNotice`; odlišují FIXTURE, LIVE a neověřené místnosti.
  Při chybějícím zdroji neprohlašují konkrétní interval za ověřený.
- Výsledky nástrojů se před zobrazením validují. Nepodporovaný nebo neplatný
  výsledek se nezobrazuje jako surový JSON. Text se vykresluje jako prostý text,
  bez HTML a bez interpretace Markdown odkazů.
- Chyby 401 navazují na odhlášení aplikace, 404 nabízí srozumitelný pokyn začít
  nový rozhovor; 429/503 a přerušený stream jsou přiznané chyby. Přenos ani
  zastavené generování se automaticky neopakují.
- Přijatý základ #112 obsahuje kartu Potvrdit/Zrušit pro CREATE_EVENT
  a PLAN_RESERVATION při zapnuté funkci AI návrhů. [REST/MCP přírůstek A-20](AI-ACTIONS.md)
  používá stejný resolver a shared seznam potvrditelných operací. Navazující A-21
  podporuje také CREATE_RESERVATION: karta načte názvy akce/místnosti, zobrazí čas
  v Praze a poznámku; při chybě souhrnu zablokuje potvrzení a nabídne opakované čtení.
  CANCEL_RESERVATION a REGISTER_FOR_EVENT lze zatím jen uložit; karta u nich
  vysvětlí nedostupné potvrzení bez tlačítka.
  Samotný návrh nic neprovede, zápis vznikne až po úspěšném potvrzení serverem.

## Složení implementace

`chat-stream.ts` je browserový transport pro existující `POST /api/ai/chat` a
`AiStreamEventSchema`. Ověřuje content type, parsuje SSE přes hranice UTF-8
bajtů, hlídá 520 KiB a 125 sekund, uzavírá reader při `done` i při abort.
Token uživatele posílá pouze vlastnímu API; neprovádí demo login ani volání
Gemini z prohlížeče.

`useAiChat.ts` řídí rozhovor, souběh, textové delty, chyby, stop/reset a ignoruje
pozdní události starého požadavku. `AiChatPanel` vykresluje ovládání a zprávy;
`ChatToolResult` validuje a vykresluje konkrétní čtecí výsledky. Znovu se používají
shared Zod schémata, komponenty tlačítek, router, auth a coverage z projektu.

Původní návrh A-12 zmiňoval `useChat` z AI SDK. Zde je záměrně vlastní hook
`useAiChat`: backend již používá smluvené JSON SSE události EventOS, nikoli
protokol UI zpráv AI SDK. Nepřidává se proto druhý serverový protokol, provider
SDK ani změna shared kontraktu. Tato implementační volba je výslovně uvedená
v PR k review; nejde o tvrzení, že projekt používá `@ai-sdk/react`.

## Ověření

Automatické testy pokrývají rozdělené UTF-8/SSE, neplatné a nedokončené streamy,
limity, abort, chyby a změnu autentizační session, navazování konverzace, reset
a opožděné události. DOM testy přes React Testing Library a jsdom ověřují
skutečný panel, klávesnici, stop, přepnutí účtu, návrat fokusu ve StrictMode,
bezpečný text a validované karty s coverage.

```powershell
pnpm --filter @eventos/web test -- src/features/ai-chat
pnpm check
```

Dne 30. 10. 2026 prošel i oddělený prohlížečový běh v Edge přes skutečné Gemini
`gemini-3.5-flash-lite`, skutečné API a HTTP MCP: přihlášení, výpis budov,
navazující dotaz s ID a kartami místností, zavření s návratem fokusu a mobilní
šířka 390 px bez horizontálního přetékání. Mobilní dotaz „ve středu 13–16“ vedl
k požadavku na upřesnění konkrétního data. Prohlížeč nehlásil žádné JS chyby.
Jde o jednorázové živé ověření, nikoli o automatický CI test modelu či záruku
správnosti všech dalších odpovědí. DOM a transportní testy živý klíč nepotřebují.

![Desktopový panel s výsledky skutečných nástrojů](screenshots/ai-chat-desktop.png)

![Mobilní panel s upřesněním data](screenshots/ai-chat-mobile.png)

## Historický záznam prohlížečové přejímky 3. 11. 2026

Tato část zachycuje tehdejší čtecí verzi chatu. Současné ovládání je uvedené výše.

Panel je aktualizovaný podle přijatého backendu #85 v masteru `3260850`,
který obsahuje i přijatý PoC #79. PR #86 nyní cílí přímo na master.
Implementace panelu, hooku, transportu, karet a AppLayout zůstává beze změn
proti dříve schválenému `b140174`; změnil se přijatý základ a dokumentace.
Konečné přijetí panelu čeká na kontrolu výsledné revize #86 a zelené CI.

Celý `pnpm check` na propojené větvi prošel: 351 testů (63 web), lint, formát,
typy a build. Backend/MCP/shared i integrační runner jsou totožné s #85, kde
celá nová PostgreSQL integrace prošla. Na této větvi se navíc ověřil skutečný
prohlížeč Edge, React panel, SSE, HTTP MCP, REST a stejná izolovaná PostgreSQL.

Po přesměrování na přijatý master se znovu spustil celý `pnpm check` i celá
databázová integrace na nové vlastní PostgreSQL 17 databázi
`eventos_ai_chat_final_test`: čerstvé migrace, dvojí seed 2667, B-12,
katalog search/import, I-03, demo, dostupnost, oprávnění/souběh,
43 OpenAPI kontraktů, šest MCP nástrojů a obě AI cesty prošly.

**Model v novém prohlížečovém běhu byl řízený, nikoli živé Gemini.** Jeho
odpověď i screenshoty to výslovně označují. Produkční konfigurace se nemění;
použil se existující testovací preload v odděleném procesu `NODE_ENV=test`.
Google během nových živých pokusů vracel timeout a HTTP 503; podrobnosti jsou
v [záznamu backendu](AI-LIVE-VERIFICATION.md). Zkouška tedy dokládá správnost
propojení a vykreslení skutečných nástrojů, nikoli dnešní dostupnost Gemini.

Pro budovu J a 50 lidí se výsledky z browserového SSE přesně porovnaly s
přihlášeným ručním `POST /availability/search`, včetně délky celého termínu:

| Pražský termín                      | UTC interval | Odpovídající / ověřené / neověřené / volné |
| ----------------------------------- | ------------ | ------------------------------------------ |
| 7. 11. 2026 15:00–16:00, 60 minut   | 14:00–15:00  | 5 / 2 / 3 / 2                              |
| 18. 11. 2026 13:00–16:00, 180 minut | 12:00–15:00  | 5 / 2 / 3 / 0                              |

První scénář zobrazuje odkazy na místnosti a varování FIXTURE; druhý prázdný
výsledek bez odhadnutého zdroje. Oba ukazují tři neověřené místnosti, které
nejsou vydávané za volné. Ověřený je i návrat fokusu po Escape, mobilní šířka
390 px bez horizontálního přetékání a nulový počet JavaScript chyb. Počty
platí pro testovací seed, ne pro aktuální univerzitní dostupnost.

![Desktop: řízený model, skutečné API a dvě FIXTURE možnosti](screenshots/ai-chat-nov3-desktop.png)

![Mobil: řízený model, prázdný výsledek a přiznaný chybějící zdroj](screenshots/ai-chat-nov3-mobile.png)
