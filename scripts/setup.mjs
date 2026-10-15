import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const mode = process.argv[2];
if (!['mock', 'full'].includes(mode)) throw new Error('Použijte pnpm setup:mock nebo pnpm setup:full');
for (const app of mode === 'full' ? ['api', 'mcp'] : []) {
  const target = resolve(root, `apps/${app}/.env`);
  if (!existsSync(target)) copyFileSync(`${target}.example`, target);
}
const web = resolve(root, 'apps/web/.env.local');
let content = existsSync(web)
  ? readFileSync(web, 'utf8')
  : readFileSync(resolve(root, 'apps/web/.env.example'), 'utf8');
const setting = `VITE_USE_MOCKS=${mode === 'mock'}`;
// Remove duplicate flags too: dotenv would otherwise silently use the last value.
content =
  content
    .split(/\r?\n/)
    .filter((line) => !/^\s*VITE_USE_MOCKS\s*=/.test(line))
    .join('\n')
    .trimEnd() + `\n${setting}\n`;
writeFileSync(web, content);
console.log(
  mode === 'mock'
    ? 'Web je připraven s mocky. Spusťte pnpm dev a otevřete http://localhost:5173.'
    : 'Web je připraven pro API. Dále: pnpm db:up, pnpm db:deploy, pnpm db:seed, pnpm dev:full.',
);
console.log('Existující klíče a hesla v .env byly zachovány.');
