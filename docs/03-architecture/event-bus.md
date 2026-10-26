# Doménové události a event bus

Moduly se navzájem informují typovanými doménovými událostmi z `packages/shared`. Událost se vysílá **až po commitu** zdrojové transakce a slouží hlavně notifikacím ([ADR-003](../adr/003-domain-events-and-notifications.md)). Audit **není** posluchačem události: vzniká v transakci se změnou ([ADR-002](../adr/002-concurrency-and-consistency.md)).

## Události

| Událost                | Zdroj                  | Příjemce                | Stav v zadání      |
| ---------------------- | ---------------------- | ----------------------- | ------------------ |
| `reservation.approved` | schvalování (B-20)     | notifikace organizátora | pojmenovaná v B-20 |
| `reservation.rejected` | schvalování (B-20)     | notifikace organizátora | pojmenovaná v B-20 |
| `reservation.changed`  | změna rezervace (B-21) | notifikace              | pojmenovaná v B-21 |
| `room.blocked`         | blokace (B-22)         | notifikace organizátorů | pojmenovaná v B-22 |
| `stag.sync.finished`   | synchronizace (I-04)   | administrace/provoz     | pojmenovaná v I-04 |
| zrušení akce           | events (B-12)          | účastníci               | název určí B-12    |
| posun z čekací listiny | registrations (B-14)   | účastník                | navrženo, ověřit   |

Přesné názvy a tvary nese typovaný kontrakt ve `packages/shared`; tabulka je přehled.

## Průběh

```mermaid
flowchart LR
  S["service: změna, audit a záznam<br/>o notifikaci v jedné transakci"] --> C{"COMMIT"}
  C -->|selhání| X["nic se nezapíše,<br/>žádná událost"]
  C -->|úspěch| E["emit typovaná událost<br/>urychlí doručení"]
  E --> D["dispatcher:<br/>doručit uloženou zprávu"]
  P["periodické zpracování<br/>nedoručených záznamů"] --> D
  D -->|SMTP selže| R["záznam čeká na opakování"]
  R --> P
```

## Garance

| Vlastnost                                                     | Zajištění                                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Událost ani záznam nevznikne z vrácené transakce              | záznam o notifikaci se zapisuje v transakci, emit je až po commitu                                                       |
| Selhání SMTP nevrací změnu v DB                               | e-mail se odesílá po commitu, záznam zůstane pro opakování                                                               |
| Zpráva se neztratí při pádu procesu mezi commitem a doručením | perzistentní záznam v DB + periodické zpracování nedoručených ([ADR-003](../adr/003-domain-events-and-notifications.md)) |
| Opakování nevytvoří duplicitní zprávu                         | idempotentní doručení (jedinečný klíč záznamu)                                                                           |

Paměťový event bus sám doručení po pádu procesu **nezaručuje**. Garanci proto nenese bus, ale **perzistentní záznam o notifikaci** zapsaný v transakci. B-23 tuto garanci musí realizovat a prokázat testem, než ho lze označit za hotový. Rozhodnutí je v [ADR-003](../adr/003-domain-events-and-notifications.md).

Systémová upozornění jsou **automatická** a vznikají z těchto událostí. **Vlastní zpráva účastníkům** (`/events/:id/notify`) je volitelná samostatná akce organizátora a nenahrazuje je ([UC9](../02-use-cases/uc09-notifikacni-centrum.md)).

Pravidla pro posluchače:

- nesmí měnit stav, na kterém závisí správnost transakce (to patří do service),
- musí být **idempotentní**,
- nikdy nevrací „úspěch“, pokud se zprávu nepodařilo uložit.
