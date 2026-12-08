# STAG fixtures

Katalog UHK STAG a vyčištěné vzorky rozvrhů z 6. 10. 2026 (ZS 2026/27) slouží pro demo seed a testy bez sítě. Ve vzorcích zůstávají termíny, druhy a stavy výjimek. Mají nové identifikátory a ukázkové názvy. Pole `predmet` používá syntetické kódy, protože v části odpovědí STAG obsahuje volný text. Údaje o vyučujících, kontakty a volné texty z odpovědí se do vzorků neukládají.

| Soubor | Endpoint |
|---|---|
| `buildings.json` | `/ciselniky/getCiselnik?domena=BUDOVA&outputFormat=JSON` |
| `rooms/<budova>.json` | `/mistnost/getMistnostiInfo?zkrBudovy=<budova>&outputFormat=JSON` |
| `schedules/<budova>-<místnost>.json` | `/rozvrhy/getRozvrhByMistnost?budova=J&mistnost=J8&semestr=ZS&outputFormat=JSON` |

Základní adresa čtecích služeb je `https://stagws.uhk.cz/ws/services/rest2`. Při obnově vzorků rozvrhu zachovej pouze pole potřebná pro parser a testy.

`edge-cases/room-block.json` je zkrácený neosobní vzorek živého druhu B (`typAkce=Blokace`) z J/J8, ověřený 19. 10. 2026 s `rok=2026&vsechnyAkce=true&vsechnyCasyKonani=true&jenRozvrhoveAkce=false&jenBudouciAkce=false`. Název byl nahrazen obecným textem; čas, identita a struktura odpovídají zdroji. Není součástí původních 382 položek ani seedu. Slouží k ověření klienta a budoucího importu, ne k tvrzení o aktuální dostupnosti.

```powershell
Invoke-WebRequest "https://stagws.uhk.cz/ws/services/rest2/mistnost/getMistnostiInfo?zkrBudovy=B&outputFormat=JSON" -OutFile fixtures/stag/rooms/B.json
```
