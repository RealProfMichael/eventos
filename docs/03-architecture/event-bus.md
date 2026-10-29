# Doménové události a event bus

Moduly se navzájem informují typovanými doménovými událostmi z `packages/shared`. Událost se vysílá **až po commitu** zdrojové transakce a slouží hlavně notifikacím ([ADR-003](../adr/003-domain-events-and-notifications.md)). Audit **není** posluchačem události: vzniká v transakci se změnou ([ADR-002](../adr/002-concurrency-and-consistency.md)).

## Události

Názvy jsou definované v konstantě `DomainEvents` (`packages/shared/src/schemas/system.ts`) a používají se přes ni, ne jako holé řetězce.

| Událost                  | Zdroj                  | Příjemce                                |
| ------------------------ | ---------------------- | --------------------------------------- |
| `reservation.created`    | rezervace (B-13)       | určí B-23                               |
| `reservation.approved`   | schvalování (B-20)     | notifikace organizátora                 |
| `reservation.rejected`   | schvalování (B-20)     | notifikace organizátora                 |
| `reservation.changed`    | změna rezervace (B-21) | dotčení uživatelé, určí B-23            |
| `reservation.cancelled`  | rezervace (B-13)       | určí B-23                               |
| `event.updated`          | akce (B-12)            | určí B-23                               |
| `event.cancelled`        | akce (B-12)            | dosavadní účastníci a organizátor       |
| `room.blocked`           | blokace (B-22)         | notifikace organizátorů zasažených akcí |
| `registration.created`   | přihlášky (B-14)       | určí B-23                               |
| `registration.cancelled` | přihlášky (B-14)       | určí B-23                               |
| `stag.sync.finished`     | synchronizace (I-04)   | administrace a provoz                   |

- **Posun z čekací listiny nemá samostatný název události.** Vzniká jako důsledek uvolnění místa (`registration.cancelled`). Zda má vyvolat notifikaci, určí B-14 a B-23.
- Sloupec „Příjemce“ uvádí jen to, co určují [DOMAIN](../DOMAIN.md) a zadání balíčků. Ostatní příjemce a obsah upřesní B-23.
- Tvar nesené události (payload) nese typovaný kontrakt ve `packages/shared`; tabulka je přehled.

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
