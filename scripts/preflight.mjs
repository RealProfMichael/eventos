import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const mode = process.argv[2];
const web = resolve(root, 'apps/web/.env.local');
const content = existsSync(web) ? readFileSync(web, 'utf8') : '';
const mocks = /^VITE_USE_MOCKS=true\s*$/m.test(content);
const api = resolve(root, 'apps/api/.env');
const errors = [];
if (Number(process.versions.node.split('.')[0]) !== 24) errors.push('Použijte Node.js 24.');
if (mode === 'mock' && !mocks) errors.push('Nejprve spusťte pnpm setup:mock.');
if (mode === 'full' && (mocks || !existsSync(api))) errors.push('Nejprve spusťte pnpm setup:full.');
if (mode === 'full' && existsSync(api) && !/^DATABASE_URL=.+$/m.test(readFileSync(api, 'utf8')))
  errors.push('V apps/api/.env chybí DATABASE_URL.');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exitCode = 1;
}
