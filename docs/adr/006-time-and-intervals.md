# ADR-006: Čas, časové pásmo a intervaly

**Stav:** navrženo 2026-10-16 (zachycuje pravidla z [DOMAIN](../DOMAIN.md); k odsouhlasení týmem)

## Kontext

Rozvrhy, rezervace i AI vstupy („ve středu 13–16“) pracují s časem. Chyby v hranicích intervalů a letním čase vedou k falešným konfliktům nebo dvojímu přidělení.

## Rozhodnutí

1. **API a DB ukládají UTC**, UI zobrazuje `Europe/Prague`. Převody dělají sdílené funkce v `packages/shared`.
2. **Interval je `[začátek, konec)`**, začátek je vždy před koncem. Rezervace končící ve 14:00 nekoliduje s rezervací začínající ve 14:00.
3. **PATCH nejprve sloučí** nové hranice s uloženými a ověří **celý výsledný** interval.
4. Import rozvrhů správně zachází s Prahou a přechodem na letní/zimní čas. Jednorázový výskyt může mít `datum` nebo `tydenZkr=J` s `datumOd=datumDo`.
5. AI dostává v promptu dnešní datum a týden a převádí výrazy na ISO interval (A-13); při nejasnosti se doptá.

## Důsledky

- - jedna definice intervalu pro DB constraint, engine i UI
- - testovatelné hranice a DST
- − UI musí důsledně převádět; zobrazení v UTC je chyba
