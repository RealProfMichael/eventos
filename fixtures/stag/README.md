# STAG fixtures

Reálné odpovědi UHK STAG API stažené 2026-10-06 (ZS 2026/27). Slouží pro seed databáze, vývoj bez internetu a testy.

| Soubor | Endpoint |
|---|---|
| `buildings.json` | `/ciselniky/getCiselnik?domena=BUDOVA&outputFormat=JSON` |
| `rooms/<budova>.json` | `/mistnost/getMistnostiInfo?zkrBudovy=<budova>&outputFormat=JSON` |
| `schedules/<budova>-<místnost>.json` | `/rozvrhy/getRozvrhByMistnost?budova=J&mistnost=J8&semestr=ZS&outputFormat=JSON` |

Base URL: `https://stagws.uhk.cz/ws/services/rest2` (bez přihlášení). Další data stáhneš např.:

`edge-cases/room-block.json` je zkrácený neosobní vzorek živého druhu B (`typAkce=Blokace`) z J/J8, ověřený 19. 10. 2026 s `rok=2026&vsechnyAkce=true&vsechnyCasyKonani=true&jenRozvrhoveAkce=false&jenBudouciAkce=false`. Název byl nahrazen obecným textem; čas, identita a struktura odpovídají zdroji. Není součástí původních 382 položek ani seedu. Slouží k ověření klienta a budoucího importu, ne k tvrzení o aktuální dostupnosti.

```powershell
Invoke-WebRequest "https://stagws.uhk.cz/ws/services/rest2/mistnost/getMistnostiInfo?zkrBudovy=B&outputFormat=JSON" -OutFile fixtures/stag/rooms/B.json
```
