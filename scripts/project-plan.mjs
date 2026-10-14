import { readdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import prettier from 'prettier';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const plan = JSON.parse(readFileSync(resolve(root, 'scripts/work-packages.json'), 'utf8'));
const byId = new Map(plan.packages.map((p) => [p.id, p]));
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
assert(byId.size === plan.packages.length, 'Duplicitní WP ID');
const visited = new Set();
function visit(id, stack = []) {
  assert(!stack.includes(id), `Cyklus závislostí: ${[...stack, id].join(' -> ')}`);
  if (visited.has(id)) return;
  const wp = byId.get(id);
  assert(wp, `Neznámý balíček ${id}`);
  assert(plan.phases[wp.phase], `Neznámá fáze ${id}`);
  assert(wp.paths?.length && wp.acceptance?.length, `Chybí rozsah/přijetí ${id}`);
  for (const dep of [...wp.depends, ...(wp.integrationDepends ?? [])]) {
    assert(byId.has(dep), `Neznámá závislost ${dep} u ${id}`);
    assert(byId.get(dep).phase <= wp.phase, `Závislost ${dep} je v pozdější fázi než ${id}`);
    visit(dep, [...stack, id]);
  }
  visited.add(id);
}
for (const wp of plan.packages) visit(wp.id);
const wpLink = (id) => `[WP-${id}](BACKLOG.md#wp-${id.toLowerCase()})`;
const gates = {
  0: 'Tým spustí mock režim, převezme první Issues a pošle malé PR. Ověřit výjimku pro šest členů.',
  1: 'První konzultace: business, UC, architektura a model; živý STAG import a ověřený čtecí LLM/MCP PoC.',
  2: 'Kontrolní den: ruční hledání -> akce -> rezervace -> přihláška; AI čte a provede první potvrzený zápis. Souběh a oprávnění jsou testované.',
  3: 'Výpadek místnosti -> alternativy -> přesun -> upozornění a audit; úplná ruční i AI cesta. Druhá konzultace proběhne před touto uzávěrkou (termín dohodne vedoucí).',
  4: 'Finální odevzdání: alespoň pět vizuálních UC, reprodukovatelné spuštění, kompletní dokumentace a nacvičené demo pro business zadavatele.',
};
let roadmap =
  '# Plán projektu EventOS\n\n<!-- GENERATED: scripts/work-packages.json; pnpm plan:generate -->\n\nTento plán vzniká z jednoho zdroje: `scripts/work-packages.json`. Neupravujte generované soubory ručně. Podrobné zadání každého balíčku je v [BACKLOG.md](BACKLOG.md). `planned` znamená, že balíček dosud není celý hotový; existující základ popisuje README.\n\nTermíny vycházejí z prezentace předmětu, naše interní uzávěrka rozšíření je 25. listopadu. AI zápis ověříme už na kontrolním dni. Tým nemá být rozdělen na šest lidí čekajících na sebe: kontrakty a mocky umožňují souběžný vývoj, `depends` určují podmínky dokončení.\n\n';
for (const [phase, p] of Object.entries(plan.phases)) {
  roadmap += `## ${p.name} · ${p.due}\n\n${gates[phase]}\n\n| Balíček | Oblast | Výsledek | Dokončit po |\n| --- | --- | --- | --- |\n`;
  for (const wp of plan.packages.filter((w) => w.phase === Number(phase)))
    roadmap += `| ${wpLink(wp.id)} | ${wp.cat} | ${wp.state === 'done' ? '✓ ' : wp.state === 'review' ? 'Review: ' : ''}${wp.title} | ${wp.depends.map(wpLink).join(', ') || '—'} |\n`;
  if (phase === '1')
    roadmap +=
      '\nB-10, B-11, FE-10 a Q-01 jsme předsunuli z fáze 2 do fáze 1, aby vznikla rezerva na integraci a opravy. `review` znamená implementováno a čeká na kolegu/CI; `done` až po přijetí PR. Termíny ostatních fází a jejich cíle se nemění. FE-04/FE-10 používají existující UI komponenty a nečekají na celé rozšíření FE-01.\n';
  roadmap += '\n';
}
roadmap +=
  '## Přebírání práce\n\nVyberte otevřené Issue bez assignee, přihlaste se jako řešitel a napište rozsah prvního PR. Pro společné soubory (kontrakty, migrace, router, registrace MCP tools) koordinujte krátké integrační PR. Podmínky přijetí a soubory jsou v backlogu, postup v [CONTRIBUTING](../CONTRIBUTING.md). S/M/L je relativní složitost, nikoli příslib počtu dní.\n';
let backlog =
  '# Pracovní balíčky\n\n<!-- GENERATED: scripts/work-packages.json; pnpm plan:generate -->\n\nJeden balíček je cíl, nikoli povinně jeden velký PR. Rozdělte jej na malé ověřitelné kroky. Soubory v rozsahu jsou místa práce, ne výhradní vlastnictví. `depends` a integrační závislosti musí být hotové při přijetí balíčku; frontend může začít proti sdílenému kontraktu a vlastnímu MSW souboru.\n\n';
for (const wp of plan.packages) {
  backlog += `## WP-${wp.id}\n\n**${wp.title}** · ${wp.cat} · ${wp.size} · ${wp.state}\n\nFáze ${wp.phase}, uzávěrka ${plan.phases[wp.phase].due}.\n\n${wp.desc}\n\n**Rozsah:** ${wp.paths.map((p) => '`' + p + '`').join(', ')}.\n\n**Dokončit po:** ${wp.depends.map(wpLink).join(', ') || 'bez závislostí'}.\n\n`;
  if (wp.integrationDepends?.length)
    backlog += `**Pro připojení ke skutečnému API:** ${wp.integrationDepends.map(wpLink).join(', ')}.\n\n`;
  backlog += '**Přijetí:**\n\n' + wp.acceptance.map((a) => `- ${a}`).join('\n') + '\n\n';
}
for (const [name, value] of Object.entries({ 'docs/ROADMAP.md': roadmap, 'docs/BACKLOG.md': backlog })) {
  const formatted = await prettier.format(value, { parser: 'markdown', printWidth: 110 });
  const path = resolve(root, name);
  if (process.argv.includes('--write')) writeFileSync(path, formatted);
  else
    assert(
      existsSync(path) && readFileSync(path, 'utf8').replaceAll('\r\n', '\n') === formatted,
      `${name} není aktuální; spusť pnpm plan:generate`,
    );
}
function files(folder) {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    if (
      ['.git', 'node_modules', 'dist', '.turbo', 'coverage', 'test-results', 'playwright-report'].includes(
        entry.name,
      )
    )
      return [];
    const path = resolve(folder, entry.name);
    return entry.isDirectory() ? files(path) : [path];
  });
}
for (const path of files(root).filter((p) => /\.(md|ts|tsx|mjs|yml|json)$/.test(p))) {
  const source = readFileSync(path, 'utf8');
  assert(!/^(<{7} |={7}\s*$|>{7} )/m.test(source), `Merge konflikt v ${relative(root, path)}`);
  for (const match of source.matchAll(/TODO\(WP-([A-Z0-9]+-\d+)\)/g))
    assert(byId.has(match[1]), `Neznámé TODO WP-${match[1]} v ${relative(root, path)}`);
  if (!path.endsWith('.md')) continue;
  const prose = source.replace(/```[\s\S]*?```/g, '');
  for (const match of prose.matchAll(/\]\(([^)]+)\)/g)) {
    const target = match[1].split('#')[0];
    if (!target || /^(https?:|mailto:|app:|codex:|\/)/.test(target)) continue;
    assert(existsSync(resolve(dirname(path), target)), `Nefunkční odkaz ${target} v ${relative(root, path)}`);
  }
}
console.log(
  `Plán: ${plan.packages.length} balíčků, bez cyklů a závislostí do pozdější fáze. Dokumenty, odkazy a TODO ověřeny.`,
);
