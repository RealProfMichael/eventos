# Katalog místností (WP-B-03)

Katalog vyžaduje přihlášení. `GET /api/rooms` vrací pole `Room[]`, pouze aktivní
místnosti, seřazené podle kapacity a poté kódu. Detail `GET /api/rooms/:id`
vrací i neaktivní místnost, aby zůstaly dostupné odkazy na dřívější rezervace.
Neexistující ID vrací 404, požadavek bez přihlášení 401.

Textový filtr `q` hledá část kódu místnosti, poznámky, typu, katedry, kódu nebo
názvu budovy. Nerozlišuje velikost písmen, odstraňuje mezery na začátku a konci;
samotné mezery znamenají hledání bez textového filtru. Jednotlivá pole se
prohledávají samostatně. Diakritika zůstává významná.

Příklad: `/api/rooms?q=počítačová&buildingCode=J&minCapacity=20` hledá místnosti
v budově J pro alespoň 20 osob, jejichž některé prohledávané pole obsahuje
„počítačová“. Všechny zadané filtry se kombinují podmínkou AND.

Další filtry: `buildingId`, `buildingCode` (přesný kód), `minCapacity` (kladné celé
číslo, jinak 400), `type` (přesný typ bez rozlišení velikosti písmen) a `feature`
(přesný název vybavení včetně velikosti písmen). Žádná shoda vrací prázdné pole.
Tvar kontraktu, detailu a stránkování se nemění. Mock používá stejná pravidla.

Ověření: `pnpm check` zahrnuje testy mocku. `pnpm test:integration` s oddělenou
databází v `TEST_DATABASE_URL` ověřuje skutečné HTTP API a PostgreSQL: hledání
v nových i původních polích, kombinaci filtrů, řazení, vynechání neaktivních
místností, detail a odpovědi 400/401/404. Testovací data po sobě odstraní.
