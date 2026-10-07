# 🗺️ Plán vývoje a Fáze (Roadmap)

Tento dokument definuje, jak budeme postupovat. Projekt je velký, proto je rozdělen do fází. Přechod do další fáze dává smysl až tehdy, když je předchozí stabilní.

> **Tip pro tým:** Každý úkol na GitHubu má štítek s fází (např. `phase:1`). Vždy přednostně zpracovávejte úkoly z aktuálně probíhající fáze.

## Fáze 0: Scaffolding a Kostra (✅ HOTOVO)
*Cíl: Nastavit základy, do kterých se bude kódovat.*
- [x] Založení repozitáře (Monorepo - Turbo).
- [x] Konfigurace sdílených typů (Zod).
- [x] Příprava Backend kostry (NestJS, databáze Prisma).
- [x] Příprava Frontend kostry (React, Tailwind, Shadcn).
- [x] Založení úkolů do GitHub Issues.

## Fáze 1: Jádro a Integrace na STAG (👷 ZAČÍNÁME)
*Cíl: Backend musí umět tahat data z UHK STAGu a obě strany (FE/BE) si musí rozumět.*
- **Datové modely (`packages/shared`):** Definitivní domluva nad tím, jak vypadá objekt Budova, Místnost, Rozvrh.
- **Katalog místností:** Stažení budov a místností z UHK API do naší aplikace.
- **Frontend UI:** Zobrazení seznamu místností a jejich detailu (může jet zatím na MSW mock datech).
- **Základní uživatelé:** Autentizace, role (Admin, Organizátor).

## Fáze 2: Inteligentní Dostupnost a AI (🧠)
*Cíl: Jádro našeho "EventOS" – zjištění, zda je místnost v daný čas volná, a zapojení AI.*
- **Dostupnost:** Backend napojí časové osy. Zohlední rozvrh ze STAGu a zjistí, kdy je volno.
- **AI Asistent (MCP):** Nakódování MCP serveru (`apps/mcp`), přes který se umělá inteligence může zeptat backendu: "Najdi mi volnou místnost pro 50 lidí ve středu".
- **AI Chat na webu:** Frontend dostane okno pro povídání si s asistentem.

## Fáze 3: Samotné Akce (Eventy) a Rezervace (📅)
*Cíl: Přeměna z "prohlížeče rozvrhu" na plnohodnotný "plánovač akcí".*
- **Tvorba eventu:** Organizátor klikne na tlačítko "Vytvořit akci" a zabere si místnost.
- **Konflikty:** Záchrana případů, kdy by se dvě akce překrývaly.
- **Registrace:** Možnost ostatních studentů přihlásit se na vytvořenou akci.
- **Kalendář:** Přehledný UI kalendář pro všechny.

## Fáze 4: Leštění a Prezentace (✨)
*Cíl: Projekt musí skvěle vypadat pro obhajobu předmětu.*
- Odchytání chyb, responzivita (aby to jelo na mobilu).
- Historie (Audit log) – kdo kdy upravil jaký event.
- E-mailové (fiktivní) upozornění na změnu akce.
- Vyplnění ukázkových dat pro perfektní závěrečné demo.
