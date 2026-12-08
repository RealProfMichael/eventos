import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const project = `eventos-full-smoke-${process.pid}`;
const webPort = process.env.WEB_HOST_PORT || '18080';
const apiPort = process.env.API_HOST_PORT || '13000';
const pgPort = process.env.POSTGRES_HOST_PORT || '15432';
const mcpPort = process.env.MCP_HOST_PORT || '13001';
const smtpPort = process.env.MAILPIT_SMTP_HOST_PORT || '11025';
const mailpitPort = process.env.MAILPIT_UI_HOST_PORT || '18025';
const env = {
  ...process.env,
  JWT_SECRET: randomBytes(32).toString('hex'),
  ADMIN_BOOTSTRAP_ENABLED: 'true',
  ADMIN_BOOTSTRAP_TOKEN: randomBytes(32).toString('hex'),
  WEB_HOST_PORT: webPort,
  API_HOST_PORT: apiPort,
  POSTGRES_HOST_PORT: pgPort,
  MCP_HOST_PORT: mcpPort,
  MAILPIT_SMTP_HOST_PORT: smtpPort,
  MAILPIT_UI_HOST_PORT: mailpitPort,
  DATABASE_URL: '',
  POSTGRES_USER: 'eventos',
  POSTGRES_PASSWORD: 'smoke#password:with/reserved@chars%23',
  POSTGRES_DB: 'eventos',
  STAG_SYNC_ENABLED: 'true',
  STAG_SYNC_BUILDINGS: 'J',
  STAG_SYNC_DAYS: '7',
  STAG_SYNC_ROOM_CODES: 'J8',
  STAG_SYNC_CRON: '0 0 1 1 *',
  TRUST_PROXY: '',
  DOCKER_NETWORK_BASE: '172.30.239',
};
const compose = (...args) =>
  execFileSync('docker', ['compose', '-p', project, '--profile', 'full', ...args], {
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
    timeout: 1_200_000,
  });
const web = `http://127.0.0.1:${webPort}`;
const api = `http://127.0.0.1:${apiPort}/api`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}

function oneMiBPng() {
  const base = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jCqkAAAAASUVORK5CYII=',
    'base64',
  );
  const iend = base.indexOf(Buffer.from('0000000049454e44ae426082', 'hex'));
  assert(iend > 0);
  const textSize = 1_048_576 - base.length - 12;
  assert(textSize >= 8);
  const text = Buffer.alloc(textSize, 0x20);
  text.write('EventOS', 0, 'ascii');
  text[7] = 0;
  return Buffer.concat([base.subarray(0, iend), pngChunk('tEXt', text), base.subarray(iend)]);
}

async function waitForHealth(path, label) {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(path);
      if (response.ok) return;
    } catch {
      // Compose services may still be starting.
    }
    await wait(1000);
  }
  compose('ps');
  throw new Error(`Timeout while waiting for ${label}: ${path}`);
}

try {
  compose('down', '--volumes', '--remove-orphans');
  compose('up', '--build', '--detach', '--wait', '--wait-timeout', '240');
  await waitForHealth(`${api}/health`, 'API');
  await waitForHealth(`${web}/health`, 'web proxy');

  const migrationCount = Number(
    execFileSync(
      'docker',
      [
        'compose',
        '-p',
        project,
        '--profile',
        'full',
        'exec',
        '-T',
        'postgres',
        'psql',
        '-U',
        'eventos',
        '-d',
        'eventos',
        '-Atc',
        'SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL',
      ],
      { cwd: process.cwd(), env, encoding: 'utf8' },
    ).trim(),
  );
  assert(migrationCount > 0, 'Fresh Docker volume did not receive Prisma migrations.');

  const invalidBootstrap = await fetch(`${web}/api/auth/bootstrap-admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'attacker@example.test',
      name: 'Unauthorized',
      password: 'StrongPassword123!',
      bootstrapToken: 'x'.repeat(env.ADMIN_BOOTSTRAP_TOKEN.length),
    }),
  });
  assert.equal(invalidBootstrap.status, 403, 'Wrong operator token must not authorize first-admin creation.');

  const bootstrap = await fetch(`${web}/api/auth/bootstrap-admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'docker-smoke@example.test',
      name: 'Docker Smoke',
      password: 'StrongPassword123!',
      bootstrapToken: env.ADMIN_BOOTSTRAP_TOKEN,
    }),
  });
  assert.equal(bootstrap.status, 201, `Bootstrap through proxy returned ${bootstrap.status}.`);
  const login = await fetch(`${web}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'docker-smoke@example.test', password: 'StrongPassword123!' }),
  });
  assert.equal(login.status, 201, `Login through proxy returned ${login.status}.`);
  const { accessToken } = await login.json();
  assert(accessToken, 'Login did not return an access token.');

  const created = await fetch(`${web}/api/events`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Docker image smoke', expectedAttendees: 1 }),
  });
  assert.equal(created.status, 201, `Creating upload target returned ${created.status}.`);
  const { id } = await created.json();
  const form = new FormData();
  form.append('image', new Blob([oneMiBPng()], { type: 'image/png' }), 'one-mib.png');
  const uploaded = await fetch(`${web}/api/events/${id}/image`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  assert.equal(uploaded.status, 201, `1 MiB PNG through Nginx returned ${uploaded.status}.`);
  console.log(
    `Docker full-stack smoke passed: ${migrationCount} migrations, login, and 1 MiB PNG upload through Nginx.`,
  );
} catch (error) {
  try {
    compose('logs', '--no-color', '--tail=100');
  } catch {
    // Keep the original smoke failure.
  }
  throw error;
} finally {
  const down = spawnSync(
    'docker',
    ['compose', '-p', project, '--profile', 'full', 'down', '--volumes', '--remove-orphans'],
    { cwd: process.cwd(), env, stdio: 'inherit', timeout: 120_000 },
  );
  if (down.status !== 0) process.exitCode = down.status ?? 1;
}
