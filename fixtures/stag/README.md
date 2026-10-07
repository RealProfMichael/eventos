# STAG fixtures

Reálné odpovědi UHK STAG API stažené 2026-10-06 (ZS 2026/27). Slouží pro seed databáze, vývoj bez internetu a testy.

| Soubor | Endpoint |
|---|---|
| `buildings.json` | `/ciselniky/getCiselnik?domena=BUDOVA&outputFormat=JSON` |
| `rooms/<budova>.json` | `/mistnost/getMistnostiInfo?zkrBudovy=<budova>&outputFormat=JSON` |
| `schedules/<budova>-<místnost>.json` | `/rozvrhy/getRozvrhByMistnost?budova=J&mistnost=J8&semestr=ZS&outputFormat=JSON` |

Base URL: `https://stagws.uhk.cz/ws/services/rest2` (bez přihlášení). Další data stáhneš např.:

```powershell
Invoke-WebRequest "https://stagws.uhk.cz/ws/services/rest2/mistnost/getMistnostiInfo?zkrBudovy=B&outputFormat=JSON" -OutFile fixtures/stag/rooms/B.json
```
