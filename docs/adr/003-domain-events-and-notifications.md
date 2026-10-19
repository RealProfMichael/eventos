# ADR-003: Doménové události a doručení notifikací

**Stav:** navrženo 2026-10-16, revidováno 2026-10-19 (perzistentní doručení je povinné; detail realizace určí B-23)

## Kontext

Změny (schválení, přesun, výpadek, zrušení) mají vyvolat notifikace a e-maily. Pád SMTP nesmí vrátit databázovou změnu a uložená notifikace se zachová pro opakování. Paměťový event bus sám nezaručuje doručení po pádu procesu, proto musí B-23 **vyřešit perzistenci doručení a opakování před označením za hotové** ([DOMAIN](../DOMAIN.md)).

## Rozhodnutí

1. **Typované doménové události** ve `packages/shared`, vysílané **až po commitu** zdrojové transakce.
2. **Audit není posluchač.** Vzniká v transakci se změnou ([ADR-002](002-concurrency-and-consistency.md)).
3. **Doručení notifikací je perzistentní.** Záznam o zamýšlené notifikaci (příjemce, typ, obsah, stav doručení) se zapíše **ve stejné transakci** jako změna (transakční outbox). Zápis nic neodesílá; samotné doručení probíhá po commitu. Událost po commitu doručení pouze **urychlí**; navíc nedoručené záznamy periodicky zpracovává dispatcher, takže pád procesu mezi commitem a doručením zprávu neztratí.
4. **Selhání SMTP** nevrací změnu v DB. Záznam zůstane ve stavu čekajícím na opakování a in-app zpráva je uživateli dostupná. Doručení je idempotentní (jedinečný klíč záznamu), opakování nevytvoří duplicitní zprávu.
5. **Podrobnosti** (schéma tabulky, strategie opakování, počet pokusů, způsob spouštění dispatcheru) určí B-23. Nesmějí oslabit body 3 a 4. Balíček nelze označit za hotový bez testu, který prokáže, že zpráva po pádu mezi commitem a doručením nezmizí.

## Alternativy

- **Paměťový bus a opakování pouze již uložených zpráv:** **zamítnuto.** Událost vzniklá po commitu, ale před uložením zprávy, se při pádu procesu ztratí. Nesplňuje požadavek na perzistenci doručení, kterou DOMAIN ukládá B-23.
- **Odeslání e-mailu uvnitř transakce:** zamítnuto. Selhání nebo zpomalení SMTP by ovlivnilo databázovou změnu.

## Důsledky

- - selhání SMTP ani pád procesu neovlivní doménovou změnu a zpráva se neztratí
- - posluchači jsou idempotentní a oddělení od služeb
- − přibývá tabulka (nebo stavový záznam) a proces doručování
- − služby, které vyvolávají notifikace, zapisují záznam v transakci a musí ho předat dál (`tx`)
