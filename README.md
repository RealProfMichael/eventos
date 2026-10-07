# 🚀 EventOS

**Chytrý univerzitní systém pro plánování a operativní správu akcí, napojený na reálná data UHK.**

Tento repozitář obsahuje kompletní kód (monorepo). Vše, co potřebujete pro vývoj, je zde.

---

## 🏗️ Jak to funguje (Základní kámen)

Projekt používá moderní architekturu rozdělenou do 3 hlavních částí, které spolu mluví přes "sdílená pravidla":

1. **`apps/web` (Frontend):** Uživatelské rozhraní v Reactu (Vite, Tailwind). Tady se kliká.
2. **`apps/api` (Backend):** Server v NestJS napojený na databázi Prisma (PostgreSQL). Zde je veškerá logika a data.
3. **`apps/mcp` (AI Asistent):** Speciální server, který umožňuje umělé inteligenci (např. v chatu) sahat do našeho systému, vyhledávat místnosti a navrhovat alternativy.
4. **`packages/shared` (Společná řeč):** Zde jsou definovány typy dat (Zod schémata). Pokud Backend posílá "Místnost", tady je napsáno, jak má vypadat. Zabráníme tím chybám, kdy si Fronten a Backend nerozumí.

---

## 🏃‍♂️ Jak to spustit lokálně

### 1. Stažení a instalace
Potřebujete: Node.js (v24 LTS) a pnpm (`npm install -g pnpm`).

```bash
git clone <url-tohoto-repa>
cd eventos
pnpm install
```

### 2. Dvě možnosti spuštění

Máme 2 způsoby, jak projekt spustit. Vyberte si ten, který vám teď vyhovuje:

**A) Chci jen dělat Frontend (Bez Dockeru a Databáze)**
Nemusíte řešit databázi! Frontend umí jet na falešných datech (MSW mocky).
```bash
# Zkopírujte env soubor a zapněte mocky:
cp apps/web/.env.example apps/web/.env.local
# (ve Windows použijte copy místo cp)
# Otevřete apps/web/.env.local a nastavte: VITE_USE_MOCKS=true

pnpm dev
```

**B) Chci dělat na celém systému (Frontend + Backend + Databáze)**
Potřebujete běžící Docker Desktop.
```bash
# 1. Nastartuje databázi (PostgreSQL) na pozadí
pnpm db:up

# 2. Vytvoří tabulky a naplní je ukázkovými daty z UHK STAG
pnpm db:migrate
pnpm db:seed

# 3. Spustí celý projekt (Web, API, MCP)
pnpm dev
```

### 3. Kde to běží?
* Web (UI): `http://localhost:5173`
* API: `http://localhost:3000/api`
* Databáze (prohlížeč): `http://localhost:8080` (jméno i heslo: `eventos`)

*(Demo účty pro přihlášení: `admin@eventos.local`, heslo: `eventos123`)*

---

## 🗺️ Plány a vývoj (Kam směřujeme)

Práce je rozdělena do fází, abychom se vzájemně neblokovali.
**👉 Kompletní plán vývoje a fází najdete v: [docs/ROADMAP.md](./docs/ROADMAP.md)**

## 🤝 Jak se zapojit (Pro tým)

<<<<<<< HEAD


=======
Než začnete psát kód, přečtěte si prosím pravidla spolupráce. Je to nutné, abychom zamezili konfliktům na gitu.
**👉 Krátký návod jak spolupracovat: [CONTRIBUTING.md](./CONTRIBUTING.md)**

