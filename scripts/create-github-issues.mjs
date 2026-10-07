#!/usr/bin/env node
/**
 * Vytvoří GitHub labely a Issues ze scripts/work-packages.json.
 *
 *   pnpm issues:dry-run   – jen vypíše, co by vytvořil
 *   pnpm issues:create    – skutečně vytvoří (nutné: `gh auth login` a být ve složce repa s remote na GitHub)
 *
 * Skript je idempotentní: issue s titulkem začínajícím "[WP-<id>]" znovu nevytvoří.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dryRun = process.argv.includes('--dry-run');
const here = dirname(fileURLToPath(import.meta.url));
const { phases, packages } = JSON.parse(readFileSync(join(here, 'work-packages.json'), 'utf8'));

const CAT_LABELS = {
  fe: ['1d76db', 'Frontend'],
  be: ['0e8a16', 'Backend'],
  int: ['5319e7', 'Integrace STAG'],
  ai: ['d93f0b', 'AI / MCP'],
  ops: ['555555', 'DevOps / infra'],
  doc: ['fbca04', 'Dokumentace'],
  qa: ['c2e0c6', 'Testy'],
};

const labels = [
  ...Object.entries(CAT_LABELS).map(([k, [color, desc]]) => ({ name: `cat:${k}`, color, desc })),
  ...Object.entries(phases).map(([k, p]) => ({ name: `phase:${k}`, color: 'bfdadc', desc: `${p.name} (do ${p.due})` })),
  ...['S', 'M', 'L'].map((s) => ({ name: `size:${s}`, color: 'ededed', desc: { S: '≤ 1 den', M: '2–3 dny', L: '~ týden' }[s] })),
];

function gh(args) {
  if (dryRun) {
    console.log('  gh', args.map((a) => (a.includes(' ') ? JSON.stringify(a) : a)).join(' ').slice(0, 160));
    return '';
  }
  return execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

function body(wp) {
  const deps = wp.depends.length ? wp.depends.map((d) => `WP-${d}`).join(', ') : '— (lze začít hned)';
  return [
    `**Pracovní balíček:** WP-${wp.id}`,
    `**Fáze:** ${phases[wp.phase].name} (termín ${phases[wp.phase].due})`,
    `**Kategorie:** ${CAT_LABELS[wp.cat][1]} · **Velikost:** ${wp.size}`,
    `**Závisí na:** ${deps}`,
    '',
    '### Cíl',
    wp.desc,
    '',
    '### Definition of Done',
    '- [ ] Funguje lokálně, prochází lint / typecheck / testy',
    '- [ ] Kontrakt v `packages/shared` aktualizován (pokud se mění API)',
    '- [ ] Odstraněny `TODO(WP-' + wp.id + ')` komentáře a placeholdery',
    '',
    'Detaily: `docs/ROADMAP.md`. V kódu hledej `TODO(WP-' + wp.id + ')`.',
  ].join('\n');
}

console.log(dryRun ? '=== DRY RUN ===' : '=== Vytvářím labely a issues ===');

console.log(`\nLabely (${labels.length}):`);
for (const l of labels) gh(['label', 'create', l.name, '--color', l.color, '--description', l.desc, '--force']);

let existing = new Set();
if (!dryRun) {
  const out = gh(['issue', 'list', '--state', 'all', '--limit', '500', '--json', 'title', '--jq', '.[].title']);
  existing = new Set(out.split('\n').filter(Boolean));
}

console.log(`\nIssues (${packages.length}):`);
for (const wp of packages) {
  const title = `[WP-${wp.id}] ${wp.title}`;
  if ([...existing].some((t) => t.startsWith(`[WP-${wp.id}]`))) {
    console.log(`  = už existuje: ${title}`);
    continue;
  }
  console.log(`  + ${title}`);
  gh([
    'issue', 'create',
    '--title', title,
    '--body', body(wp),
    '--label', `cat:${wp.cat}`,
    '--label', `phase:${wp.phase}`,
    '--label', `size:${wp.size}`,
  ]);
}

console.log('\nHotovo.' + (dryRun ? ' Pro skutečné vytvoření spusť `pnpm issues:create`.' : ''));
