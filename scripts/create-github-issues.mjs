#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = 'RealProfMichael/eventos';
const dryRun = process.argv.includes('--dry-run');
const sync = process.argv.includes('--sync');
const here = dirname(fileURLToPath(import.meta.url));
const { phases, packages } = JSON.parse(readFileSync(join(here, 'work-packages.json'), 'utf8'));
const cats = {
  fe: ['1d76db', 'Frontend'],
  be: ['0e8a16', 'Backend'],
  int: ['5319e7', 'Integrace STAG'],
  ai: ['d93f0b', 'AI / MCP'],
  ops: ['555555', 'Provoz'],
  doc: ['fbca04', 'Dokumentace'],
  qa: ['c2e0c6', 'Testy'],
};
function gh(args) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    timeout: 45_000,
    env: { ...process.env, GH_PROMPT_DISABLED: '1' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}
function api(path, method = 'GET', data) {
  if (data === undefined) return JSON.parse(gh(['api', path, '--method', method]));
  const directory = mkdtempSync(join(tmpdir(), 'eventos-github-'));
  const file = join(directory, 'request.json');
  try {
    writeFileSync(file, JSON.stringify(data), 'utf8');
    return JSON.parse(gh(['api', path, '--method', method, '--input', file]));
  } finally {
    unlinkSync(file);
    rmdirSync(directory);
  }
}
const existing = JSON.parse(
  gh(['api', `repos/${repo}/issues?state=all&per_page=100`, '--paginate', '--slurp']),
)
  .flat()
  .filter((i) => !i.pull_request);
const index = new Map(existing.map((i) => [/^\[WP-([A-Z0-9]+-\d+)\]/.exec(i.title)?.[1], i]));
const link = (id) =>
  index.has(id)
    ? `[#${index.get(id).number} – WP-${id}](https://github.com/${repo}/issues/${index.get(id).number})`
    : `WP-${id}`;
const begin = '<!-- EVENTOS-WP:BEGIN -->';
const end = '<!-- EVENTOS-WP:END -->';
function managed(wp) {
  return [
    begin,
    `**Pracovní balíček:** WP-${wp.id}`,
    `**Fáze:** ${phases[wp.phase].name} · ${phases[wp.phase].due}`,
    `**Oblast:** ${cats[wp.cat][1]} · relativní velikost ${wp.size}`,
    `**Dokončit po:** ${wp.depends.map(link).join(', ') || 'bez závislostí'}`,
    ...(wp.integrationDepends?.length
      ? [`**Pro integraci se skutečným API:** ${wp.integrationDepends.map(link).join(', ')}`]
      : []),
    '',
    '### Cíl',
    wp.desc,
    '',
    '### Místo práce',
    wp.paths.map((p) => `- \`${p}\``).join('\n'),
    '',
    '### Podmínky přijetí',
    wp.acceptance.map((a) => `- [ ] ${a}`).join('\n'),
    '',
    'Závislosti určují dokončení; frontend může začít proti kontraktu a vlastnímu mocku. Balíček lze rozdělit na menší PR. Stav práce a řešitel se spravují v Issue; zdrojem zadání je scripts/work-packages.json.',
    end,
  ].join('\n');
}
function body(wp, old = '') {
  const next = managed(wp);
  if (old.includes(begin) && old.includes(end))
    return old.slice(0, old.indexOf(begin)) + next + old.slice(old.indexOf(end) + end.length);
  // Upgrade only the recognizable original generated body; preserve notes after it.
  const legacy =
    /^\*\*Pracovní balíček:\*\* WP-[\s\S]*?Detaily: `docs\/ROADMAP\.md`\. V kódu hledej `TODO\(WP-[^)]+\)`\./.exec(
      old,
    );
  if (legacy) return next + old.slice(legacy[0].length);
  return old ? `${next}\n\n### Týmové poznámky (zachováno)\n\n${old}` : next;
}
const labels = [
  ...Object.entries(cats).map(([key, [color, description]]) => ({ name: `cat:${key}`, color, description })),
  ...Object.entries(phases).map(([key, p]) => ({
    name: `phase:${key}`,
    color: 'bfdadc',
    description: `${p.name} (${p.due})`,
  })),
  ...['S', 'M', 'L'].map((s) => ({
    name: `size:${s}`,
    color: 'ededed',
    description: `Relativní složitost ${s}`,
  })),
];
if (!dryRun) {
  const existingLabels = api(`repos/${repo}/labels?per_page=100`);
  for (const label of labels) {
    const previous = existingLabels.find((l) => l.name === label.name);
    if (previous && previous.color === label.color && previous.description === label.description) continue;
    api(
      `repos/${repo}/labels${previous ? '/' + encodeURIComponent(label.name) : ''}`,
      previous ? 'PATCH' : 'POST',
      label,
    );
  }
}
let changed = 0;
for (const wp of packages) {
  const issue = index.get(wp.id);
  const title = `[WP-${wp.id}] ${wp.title}`;
  const nextBody = body(wp, issue?.body);
  if (issue && !sync) {
    console.log(`Beze změny #${issue.number}: WP-${wp.id}`);
    continue;
  }
  const desired = [`cat:${wp.cat}`, `phase:${wp.phase}`, `size:${wp.size}`];
  const previous = issue?.labels.map((l) => l.name) ?? [];
  const obsolete = previous.filter((l) => /^(cat|phase|size):/.test(l) && !desired.includes(l));
  if (
    issue &&
    issue.title === title &&
    issue.body === nextBody &&
    !obsolete.length &&
    desired.every((l) => previous.includes(l))
  )
    continue;
  changed++;
  console.log(
    `${dryRun ? 'Náhled: ' : ''}${issue ? `Aktualizace #${issue.number}` : 'Nové Issue'}: ${title}`,
  );
  if (dryRun) continue;
  const result = api(`repos/${repo}/issues${issue ? '/' + issue.number : ''}`, issue ? 'PATCH' : 'POST', {
    title,
    body: nextBody,
    labels: [...previous.filter((l) => !obsolete.includes(l) && !desired.includes(l)), ...desired],
  });
  if (!issue) {
    assertNumber(result.number);
    index.set(wp.id, { number: result.number });
  }
}
function assertNumber(number) {
  if (!Number.isInteger(number) || number < 1) throw new Error('Nelze ověřit ID nového Issue.');
}
console.log(
  `${changed} změn. ${dryRun ? 'Bez zápisu.' : ''} Assignees, stav Issues, komentáře a vlastní labely se nemění.`,
);
