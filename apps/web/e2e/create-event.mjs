import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import process from 'node:process';
import console from 'node:console';
import { URL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { CreateEventSchema, EventDetailSchema, ReservationSchema } from '@eventos/shared';

// This script writes through the actual API. Run only against a disposable, seeded test stack.
const db = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://invalid/invalid');
assert(
  ['postgres:', 'postgresql:'].includes(db.protocol) && /^\/[^/]+_test$/.test(db.pathname),
  'Set TEST_DATABASE_URL to an isolated database ending in _test.',
);
const base = process.env.EVENTOS_E2E_BASE_URL ?? 'http://localhost:5173';
assert(
  ['localhost', '127.0.0.1'].includes(new URL(base).hostname),
  'Browser verification is limited to a local test stack.',
);
const requireApi = createRequire(new URL('../../api/package.json', import.meta.url));
const { PrismaClient } = requireApi('@prisma/client');
const prisma = new PrismaClient({ datasourceUrl: db.href });
const id = randomUUID();
const title = `FE11 browser ${id}`;
const artifacts = resolve('../../test-results/fe11');
let browser;
let page;

async function login(target, email) {
  await target.goto(`${base}/login`);
  await target.locator('input[type=email]').fill(email);
  await target.locator('input[type=password]').fill('eventos123');
  await target.getByRole('button', { name: 'Přihlásit se', exact: true }).click();
  await target.waitForURL((url) => url.pathname !== '/login');
}
try {
  const day = 86_400_000;
  const startsAt = new Date((Math.ceil(Date.now() / day) + 7) * day + 14 * 3_600_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);
  const localTime = new Intl.DateTimeFormat('cs-CZ', {
    timeZone: 'Europe/Prague',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const building = await prisma.building.create({
    data: {
      code: `FE11-${id}`,
      name: 'FE-11 browser test',
      source: 'LOCAL',
      rooms: {
        create: {
          code: 'WIZARD',
          type: 'Učebna',
          source: 'LOCAL',
          capacity: 30,
          requiresApproval: false,
          scheduleSource: 'FIXTURE',
          scheduleSyncedAt: new Date(),
          scheduleCoveredFrom: startsAt,
          scheduleCoveredTo: endsAt,
        },
      },
    },
    include: { rooms: true },
  });
  const [room] = building.rooms;
  await mkdir(artifacts, { recursive: true });
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 950 } });
  page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await login(page, 'organizator@eventos.local');
  const token = await page.evaluate(() => globalThis.localStorage.getItem('eventos.token'));
  const headers = { Authorization: `Bearer ${token}` };
  const buildings = await page.request.get(`${base}/api/buildings`, { headers });
  assert.equal(buildings.status(), 200);
  assert(
    (await buildings.json()).some((item) => item.id === building.id),
    'The API must use the isolated TEST_DATABASE_URL containing this run’s fixture.',
  );
  await page.goto(`${base}/events/new`);
  await page.getByLabel('Název akce', { exact: true }).fill(title);
  await page.getByLabel('Popis', { exact: true }).fill('Ověření průvodce proti skutečnému API.');
  await page.getByLabel('Počet účastníků', { exact: true }).fill('10');
  await page.getByLabel('Limit přihlášek (volitelný)', { exact: true }).fill('12');
  await page.getByRole('button', { name: 'Pokračovat', exact: true }).click();
  await page.getByLabel('Datum', { exact: true }).fill(startsAt.toISOString().slice(0, 10));
  await page.getByLabel('Od · Praha', { exact: true }).fill(localTime.format(startsAt));
  await page.getByLabel('Do · Praha', { exact: true }).fill(localTime.format(endsAt));
  await page.getByRole('button', { name: 'Pokračovat', exact: true }).click();
  await page.getByLabel('Budova', { exact: true }).selectOption(building.code);
  await page.locator(`input[type="radio"][value="${room.id}"]`).check();
  await page.getByRole('button', { name: 'Pokračovat', exact: true }).click();
  await page.getByText('Kontrola konfliktů prošla.', { exact: true }).waitFor();
  await page.screenshot({ path: resolve(artifacts, 'summary-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page.evaluate(() => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth),
    'Wizard must fit a mobile viewport.',
  );
  await page.screenshot({ path: resolve(artifacts, 'summary-mobile.png'), fullPage: true });
  // Model a race after the draft is persisted. Retry must PATCH/reuse it, never POST a second event.
  let eventWrites = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/events' && request.method() === 'POST') eventWrites++;
  });
  await page.route('**/api/reservations', async (route) => {
    if (route.request().method() === 'POST')
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ statusCode: 409, message: 'FE11 řízená kolize po uložení konceptu.' }),
      });
    else await route.continue();
  });
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/events' && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Vytvořit akci a rezervaci', exact: true }).click();
  const response = await created;
  assert.equal(response.status(), 201);
  const event = await response.json();
  await page.getByText('FE11 řízená kolize po uložení konceptu.', { exact: true }).waitFor();
  const before = await page.request.get(`${base}/api/events/${event.id}`, { headers });
  assert.equal(before.status(), 200);
  assert.equal(EventDetailSchema.parse(await before.json()).reservations.length, 0);
  await page.unroute('**/api/reservations');
  const reserved = page.waitForResponse(
    (result) =>
      new URL(result.url()).pathname === '/api/reservations' && result.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Dokončit rezervaci konceptu', exact: true }).click();
  const reservedResponse = await reserved;
  assert.equal(reservedResponse.status(), 201);
  const reservation = ReservationSchema.parse(await reservedResponse.json());
  await page.getByRole('heading', { name: 'Akce a rezervace jsou uložené', exact: true }).waitFor();
  assert.equal(reservation.eventId, event.id);
  assert.equal(reservation.roomId, room.id);
  assert.equal(reservation.startsAt, startsAt.toISOString());
  assert.equal(reservation.endsAt, endsAt.toISOString());
  assert.equal(reservation.status, 'CONFIRMED');
  assert.equal(eventWrites, 1);
  const detailResponse = await page.request.get(`${base}/api/events/${event.id}`, { headers });
  const detail = EventDetailSchema.parse(await detailResponse.json());
  assert.equal(detail.status, 'DRAFT');
  assert.equal(detail.registrationOpen, false);
  assert.equal(detail.reservations.length, 1);

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await login(memberPage, 'student@eventos.local');
  await memberPage.goto(`${base}/events/new`);
  await memberPage.getByRole('heading', { name: 'Přístup není povolen' }).waitFor();
  assert.equal(await memberPage.getByRole('button', { name: 'Vytvořit akci a rezervaci' }).count(), 0);
  const memberToken = await memberPage.evaluate(() => globalThis.localStorage.getItem('eventos.token'));
  const denied = await memberPage.request.post(`${base}/api/events`, {
    headers: { Authorization: `Bearer ${memberToken}` },
    data: CreateEventSchema.parse({ title: 'Zakázaný zápis', expectedAttendees: 10 }),
  });
  assert.equal(denied.status(), 403);
  await memberContext.close();
  assert.deepEqual(errors, []);
  console.log(
    `FE-11 browser OK: four steps, Prague UTC conversion, persisted draft after 409, retry without duplicates, ${reservation.status}, MEMBER UI/API denial, desktop/mobile.`,
  );
} catch (error) {
  if (page)
    await page.screenshot({ path: resolve(artifacts, 'failure.png'), fullPage: true }).catch(() => undefined);
  throw error;
} finally {
  await Promise.all([browser?.close(), prisma.$disconnect()]);
}
