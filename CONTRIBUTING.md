# 🤝 Jak spolupracujeme na kódování

Tento návod je extrémně stručný. Držte se ho, a práce ve 6 lidech půjde hladce.

## 1. Jak si vzít úkol
1. Jděte na **GitHub** do záložky **Projects** (náš board).
2. Najděte si úkol ve sloupci **Ready** (začněte s těmi, co mají štítek `phase:1`).
3. Klikněte na úkol a přiřaďte se k němu (**Assignees** -> vaše jméno). Tím dáváte ostatním vědět: *"Tohle dělám já, nesahejte mi na to."*
4. Přesuňte úkol do **In Progress**.

## 2. Jak programovat (Git workflow)
Nikdy neprogramujte přímo do hlavní větve `main`. Každý úkol má svou vlastní větev.

```bash
# 1. Ujistěte se, že máte nejnovější verzi kódu
git switch main
git pull

# 2. Vytvořte si vlastní větev pro daný úkol
# (použijte číslo vašeho WP, např. WP-BE-01)
git switch -c feat/WP-BE-01-katalog
```

Nyní můžete kódovat. Jakmile máte hotovo:

```bash
# 3. Zkontrolujte, že váš kód nemá chyby (nepovinné ale silně doporučené)
pnpm typecheck

# 4. Uložte změny (commit) a pošlete je na GitHub
git add .
git commit -m "feat(katalog): pridan backend pro seznam mistnosti"
git push -u origin feat/WP-BE-01-katalog
```

## 3. Schválení (Pull Request)
1. Jděte na GitHub a uvidíte zelené tlačítko **"Compare & pull request"**. Klikněte na něj.
2. Do popisu napište `Closes #123` (kde 123 je číslo vašeho Issue). Tím se úkol po schválení sám zavře.
3. Požádejte někoho z týmu, ať vám kód zkontroluje (Code Review).
4. Jakmile to kolega schválí, klikněte na **Squash and merge**. 
5. Váš kód je nyní v hlavní aplikaci! 🎉

## 💡 3 Zlatá pravidla, abychom si nerozbili kód
1. **Ptejte se na data:** Než napíšete Frontend nebo Backend pro nějakou novou věc (např. Event), domluvte se společně, jak budou ta data vypadat. Zapište je do `packages/shared`. Pak může dělat backendista API a frontendista obrazovku *současně* a nebudou na sebe čekat.
2. **Nesahejte si do zelí:** Moduly na backendu (`apps/api/src/modules/`) a obrazovky na frontendu (`apps/web/src/features/`) jsou izolované složky. Každý pracujte ve své.
3. **Migrace databáze:** Pokud upravíte `schema.prisma` (přidáte sloupec), musíte vytvořit migraci `pnpm db:migrate --name popis_upravy`. Nikdy neměňte schéma bez vygenerování migrace.
