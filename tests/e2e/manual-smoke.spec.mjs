import { test as base, expect } from '@playwright/test';

// Never fulfill an API request here. Every response must come from the isolated Nest API/DB.
const test = base.extend({
  page: async ({ page }, use) => {
    const external = [];
    await page.route('**/*', async (route) => {
      if (new URL(route.request().url()).origin === 'http://127.0.0.1:4173') await route.continue();
      else {
        external.push(route.request().url());
        await route.abort('blockedbyclient');
      }
    });
    await use(page);
    expect(external, 'Smoke nesmí kontaktovat STAG, LLM ani jinou externí službu.').toEqual([]);
  },
});

async function login(page, email = 'organizator@eventos.local') {
  await page.goto('/search');
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('eventos123');
  const response = page.waitForResponse(
    (r) => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Přihlásit se', exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(201);
  await expect(page).toHaveURL(/\/search$/);
  return (await result.json()).accessToken;
}

async function search(page, { from = '2026-11-19T18:00', to = '2026-11-19T21:00', capacity = '80' } = {}) {
  await page.getByLabel('Začátek okna · Praha', { exact: true }).fill(from);
  await page.getByLabel('Konec okna · Praha', { exact: true }).fill(to);
  await page.getByLabel('Délka akce v minutách', { exact: true }).fill('180');
  await page.getByLabel('Počet účastníků', { exact: true }).fill(capacity);
  await expect(page.getByLabel('Budova', { exact: true }).locator('option[value="J"]')).toHaveCount(1);
  await page.getByLabel('Budova', { exact: true }).selectOption('J');
  const response = page.waitForResponse((r) => r.url().endsWith('/api/availability/search'));
  await page.getByRole('button', { name: 'Vyhledat místnosti', exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  return result.json();
}

test('chybný login vrátí 401; správný obnoví původní stránku a přežije reload', async ({ page, request }) => {
  expect((await request.get('/api/rooms')).status()).toBe(401);
  await page.goto('/search');
  await page.locator('input[type="password"]').fill('incorrect-password');
  const failedLogin = page.waitForResponse((r) => r.url().endsWith('/api/auth/login'));
  await page.getByRole('button', { name: 'Přihlásit se', exact: true }).click();
  expect((await failedLogin).status()).toBe(401);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Nesprávný e-mail nebo heslo', { exact: true })).toBeVisible();
  await login(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Najít volnou místnost' })).toBeVisible();
  await page.getByRole('button', { name: 'Odhlásit', exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/search');
  await expect(page).toHaveURL(/\/login$/);
});

test('organizátor vyhledá ověřený FIXTURE termín a předá ho po skutečné kontrole konfliktů', async ({
  page,
}) => {
  // The fixture stays fixed while the wizard requires a future term.
  await page.clock.setFixedTime(new Date('2026-11-18T12:00:00.000Z'));
  await login(page);
  const result = await search(page);
  const room = result.items.find((item) => item.room.code === 'J1');
  expect(room).toBeDefined();
  expect(room.coverage).toMatchObject({ verified: true, source: 'FIXTURE' });
  await expect(page.getByRole('link', { name: 'J / J1', exact: true })).toBeVisible();
  await expect(
    page.getByText('Dostupnost ověřena v uloženém testovacím rozvrhu', { exact: true }),
  ).toBeVisible();
  const selection = {
    roomId: room.room.id,
    startsAt: '2026-11-19T17:00:00.000Z',
    endsAt: '2026-11-19T20:00:00.000Z',
    expectedAttendees: 80,
  };
  const waitForConflictCheck = () => page.waitForResponse((r) => r.url().endsWith('/api/availability/check'));
  const searchCheck = waitForConflictCheck();
  await page.getByRole('button', { name: 'Vybrat a pokračovat', exact: true }).click();
  const checked = await searchCheck;
  expect(checked.status()).toBe(200);
  expect(checked.request().postDataJSON()).toMatchObject(selection);
  expect(await checked.json()).toMatchObject({ ok: true, conflicts: [] });

  await expect(page).toHaveURL(/\/events\/new$/);
  await expect(page.getByLabel('Počet účastníků', { exact: true })).toHaveValue('80');
  await page.getByLabel('Název akce', { exact: true }).fill('Ověření předání termínu');
  const next = page.getByRole('button', { name: 'Pokračovat', exact: true });
  await next.click();
  await expect(page.getByLabel('Datum', { exact: true })).toHaveValue('2026-11-19');
  await expect(page.getByLabel('Od · Praha', { exact: true })).toHaveValue(/^18:00(?::00(?:\.0{1,3})?)?$/);
  await expect(page.getByLabel('Do · Praha', { exact: true })).toHaveValue(/^21:00(?::00(?:\.0{1,3})?)?$/);
  await next.click();
  const selectedRoom = page.getByRole('radio', { name: /^J \/ J1 / });
  await expect(selectedRoom).toHaveValue(room.room.id);
  await expect(selectedRoom).toBeChecked();

  const wizardCheck = waitForConflictCheck();
  await next.click();
  const confirmed = await wizardCheck;
  expect(confirmed.status()).toBe(200);
  expect(confirmed.request().postDataJSON()).toMatchObject(selection);
  await expect(page.getByText('Kontrola konfliktů prošla.', { exact: true })).toBeVisible();
});

test('obsazený termín a neověřený rozvrh se nenabídnou jako volné', async ({ page }) => {
  await login(page);
  const occupied = await search(page, { from: '2026-11-18T18:00', to: '2026-11-18T21:00' });
  expect(occupied.summary.verifiedRooms).toBeGreaterThan(0);
  expect(occupied.items).toEqual([]);
  await expect(page.getByRole('heading', { name: 'Žádná ověřená možnost' })).toBeVisible();
  const unverified = await search(page, { from: '2027-02-02T18:00', to: '2027-02-02T21:00' });
  expect(unverified.summary.matchingRooms).toBeGreaterThan(0);
  expect(unverified.summary.verifiedRooms).toBe(0);
  expect(unverified.items).toEqual([]);
  await expect(page.getByText(/Nejdříve je potřeba načíst rozvrh/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vybrat a pokračovat' })).toHaveCount(0);
});

test('člen otevře veřejnou akci z kalendáře napojeného na skutečné API', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-18T12:00:00.000Z'));
  await login(page, 'student@eventos.local');
  const calendarResponse = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/calendar' && response.request().method() === 'GET',
  );
  await page.goto('/calendar');
  const result = await calendarResponse;
  expect(result.status()).toBe(200);
  const event = (await result.json()).find((item) => item.title === 'Hackathon FIM 2026');
  expect(event).toMatchObject({ roomCode: 'J1', status: 'CONFIRMED' });
  const calendarEntry = page.getByText('Hackathon FIM 2026 · J1', { exact: true });
  await expect(calendarEntry).toBeVisible();
  await calendarEntry.click();
  await expect(page).toHaveURL(new RegExp(`/events/${event.eventId}$`));
  await expect(page.getByRole('heading', { name: 'Detail akce', exact: true })).toBeVisible();
});

test('člen nesmí otevřít průvodce ani vytvořit akci přes skutečné API', async ({ page, request }) => {
  const token = await login(page, 'student@eventos.local');
  await expect(page.getByRole('heading', { name: 'Přístup není povolen' })).toBeVisible();
  await page.goto('/events/new');
  await expect(page.getByRole('heading', { name: 'Přístup není povolen' })).toBeVisible();
  const response = await request.post('/api/events', {
    headers: { Authorization: `Bearer ${token}` },
    data: { title: 'Zakázaná akce', expectedAttendees: 80 },
  });
  expect(response.status()).toBe(403);
});
