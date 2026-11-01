# ADR-008: Oddělený LLM adapter a čtecí PoC přes MCP stdio

**Stav:** návrh, čtecí smyčka živě ověřena klíčem; zbývá potvrzení tarifu/kvót a review; 2026-10-21.

## Kontext

A-01 požaduje skutečný čtecí LLM/MCP PoC před první konzultací. V době návrhu čekal A-22 HTTP (#70) na bezpečnostní opravu; od 22. 10. je opravený a přijatý v masteru. Funkční stdio a REST dostupnost umožnily samostatně ověřit dílčí propojení. Živé ověření vlastním klíčem proběhlo 21. 10. 2026: výpis budov i hledání J3 se správným časem, FIXTURE zdrojem a neověřenými kandidáty; viz [záznam](../AI-POC.md#živé-ověření-21-10-2026).

## Rozhodnutí k ověření

- Kandidát: Google Gemini Developer API, `gemini-3.5-flash-lite`. Aktuální dostupnost, cenu a kvótu je nutné ověřit na vlastním projektu; bez automatického přechodu na placený tarif. [Návod a zdroje](../AI-POC.md#jak-získat-klíč-bez-zapnutí-placeného-účtování).
- Vlastní malý REST adapter implementuje `LlmProvider`; MCP SDK zůstává transportním klientem. Nepřidáváme další závislost pro jedno API volání. Celé modelové `content` zachovává podpisy a identifikátory nástrojů v historii podle [oficiálního protokolu](https://ai.google.dev/api/generate-content).
- `runReadAssistant` závisí na rozhraní `ReadTools`, nikoli na stdio. PoC je terminálový nástroj s jedním explicitním uživatelským tokenem. Klíč žije v lokálním backend `.env`, ne v prohlížeči ani prostředí MCP podprocesu.
- Pouze pevný seznam čtecích nástrojů. Autorizaci, časové pokrytí a konflikty určuje stávající REST. API chyby se neinterpretují jako prázdný úspěšný výsledek.
- Žádné automatické retry placených volání, omezený počet kroků/tokenů a timeout. Trasované výsledky umožní kontrolu odpovědi člověkem; sama existence čtení nedokazuje správnost textu modelu.

## Důsledky a alternativa

Alternativou bylo čekat na A-22: vznikla by zbytečná závislost A-01 na budoucím transportu. Přijetí vadného HTTP rozhraní by nevyřešilo známou chybu. Stdio dovoluje nezávislou práci bez změny cílové architektury, ale neověřuje HTTP integraci pro A-11 a nezavádí nový veřejný endpoint.

Živý tool call, návrat modelu nad výsledkem skutečného API a překlad konkrétního českého dotazu byly ověřeny. Před přijetím ADR potřebujeme ještě potvrzení konkrétní kvóty/tarifu vlastníkem a review. Při nevyhovující kvalitě nebo kvótě lze implementovat jiný `LlmProvider` bez úpravy MCP nástrojů. A-01 zatím neuzavíráme.
