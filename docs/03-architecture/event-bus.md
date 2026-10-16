# Doménové události a event bus

Moduly se navzájem informují typovanými doménovými událostmi z `packages/shared`. Událost se vysílá **až po commitu** zdrojové transakce a slouží hlavně notifikacím ([ADR-003](../adr/003-domain-events-and-notifications.md)). Audit **není** posluchačem události: vzniká v transakci se změnou ([ADR-002](../adr/002-concurrency-and-consistency.md)).

## Události

| Událost                      | Zdroj                  | Příjemce                      | Stav v zadání       |
| ---------------------------- | ---------------------- | ----------------------------- | ------------------- |
| `reservation.approved`       | schvalování (B-20)     | notifikace organizátora       | pojmenovaná v B-20  |
| `reservation.rejected`       | schvalování (B-20)     | notifikace organizátora       | pojmenovaná v B-20  |
| `reservation.changed`        | změna rezervace (B-21) | notifikace                    | pojmenovaná v B-21  |
| `room.blocked`               | blokace (B-22)         | notifikace organizátorů       | pojmenovaná v B-22  |
| `stag.sync.finished`         | synchronizace (I-04)   | administrace/provoz           | pojmenovaná v I-04  |
| zrušení akce                 | events (B-12)          | účastníci                     | název určí B-12     |
| posun z čekací listiny       | registrations (B-14)   | účastník                      | navrženo, ověřit    |

Přesné názvy a tvary nese typovaný kontrakt ve `packages/shared`; tabulka je přehled.

## Průběh

```mermaid
flowchart LR
  S["service: změna + audit<br/>v jedné transakci"] --> C{"COMMIT"}
  C -->|úspěch| E["emit typovaná událost"]
  C -->|selhání| X["žádná událost, žádný audit"]
  E --> N["notifications:<br/>uložit zprávu"]
  N --> M["odeslat e-mail"]
  M -->|SMTP selže| R["zpráva zůstává uložená,<br/>opakování"]
```

## Garance a otevřená mezera

| Vlastnost                                    | Stav                                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------------------- |
| Událost nikdy nevznikne z vrácené transakce  | zajištěno (emit až po commitu)                                                          |
| Selhání SMTP nevrací změnu v DB              | zajištěno pravidlem; uložená notifikace se zachová pro opakování                        |
| Uložená zpráva se neztratí při pádu procesu  | **po commitu, ale před uložením zprávy není zaručeno**                                  |
| Doručení po restartu                         | paměťový bus sám doručení nezaručuje                                                    |

Paměťový event bus **nepřežije pád procesu** mezi commitem a zpracováním. Balíček **B-23 musí tuto mezeru uzavřít (perzistence doručení a opakování), než ho lze označit za hotový**. Zvažované varianty a doporučení jsou v [ADR-003](../adr/003-domain-events-and-notifications.md).

Pravidla pro posluchače:

- nesmí měnit stav, na kterém závisí správnost transakce (to patří do service),
- musí být **idempotentní** (opakovaná událost nevytvoří duplicitní zprávu),
- nikdy nevrací „úspěch“, pokud se zprávu nepodařilo uložit.
