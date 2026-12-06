import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { verifyCatalogSearch } from './catalog-search-integration.mjs';
import { verifyAvailability } from './availability-integration.mjs';
import { verifyAiPoc } from './ai-poc-integration.mjs';
import { verifyAiHttp } from './ai-http-integration.mjs';
import { verifyCatalog } from './catalog-integration.mjs';
import { verifySchedules } from './schedule-integration.mjs';
import { createSyncSource, verifySyncRuns } from './sync-runs-integration.mjs';
import { verifyDemo } from './demo-integration.mjs';
import { verifyReservations } from './reservations-integration.mjs';
import { verifyRegistrations } from './registrations-integration.mjs';
import { verifyEvents } from './events-integration.mjs';
import { verifyCalendar } from './calendar-integration.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = resolve(root, 'apps/api');
const requireApi = createRequire(resolve(apiDir, 'package.json'));
const testUrl = process.env.TEST_DATABASE_URL;
assert(testUrl, 'Nastav TEST_DATABASE_URL na oddělenou PostgreSQL databázi končící _test.');
const parsed = new URL(testUrl);
assert(
  ['postgres:', 'postgresql:'].includes(parsed.protocol) && /^\/[^/]+_test$/.test(parsed.pathname),
  'Integrační test smí použít pouze PostgreSQL DB s názvem končícím _test.',
);
const syncSource = await createSyncSource();
const env = {
  ...process.env,
  DATABASE_URL: testUrl,
  // The base API tests missing configuration; the controlled AI child supplies its own fake key.
  GOOGLE_GENERATIVE_AI_API_KEY: '',
  JWT_SECRET: 'integration-only-secret',
  JWT_EXPIRES_IN: '1h',
  STAG_BASE_URL: syncSource.url,
  STAG_CACHE_TTL_MS: '0',
  STAG_HTTP_MAX_ATTEMPTS: '1',
  STAG_SYNC_ENABLED: 'false',
};
const cli = requireApi.resolve('prisma/build/index.js');
execFileSync(process.execPath, [cli, 'migrate', 'deploy'], { cwd: apiDir, env, stdio: 'inherit' });
const { PrismaClient } = requireApi('@prisma/client');
const prisma = new PrismaClient({ datasourceUrl: testUrl });
const count = async () =>
  Promise.all([
    prisma.room.count(),
    prisma.scheduleSlot.count(),
    prisma.scheduleOccurrence.count(),
    prisma.event.count(),
    prisma.reservation.count(),
    prisma.registration.count(),
    prisma.auditLog.count(),
  ]);
const seedArgs = [
  '--import',
  pathToFileURL(resolve(root, 'tests/offline-seed.mjs')).href,
  requireApi.resolve('tsx/cli'),
  'prisma/seed.ts',
];
function seed() {
  execFileSync(process.execPath, seedArgs, { cwd: apiDir, env, stdio: 'inherit' });
}
seed();
const first = await count();
seed();
assert.deepEqual(await count(), first, 'Opakovaný seed musí zachovat počty dat.');
assert.equal(first[0], 315);
assert.equal(first[1], 382);
assert(first[2] > 382);
const port = await new Promise((done, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const port = server.address().port;
    server.close(() => done(port));
  });
});
const child = spawn(process.execPath, ['dist/main.js'], {
  cwd: apiDir,
  env: { ...env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let output = '';
for (const stream of [child.stdout, child.stderr])
  stream.on('data', (chunk) => {
    output = (output + chunk.toString()).slice(-4000);
  });
const base = `http://127.0.0.1:${port}/api`;
let organizer;
let originalRole;
let eventId;
let apiEventId;
let foreignEventId;
let studentMcp;
let roomId;
let registeredUserId;
const extraUserIds = [];
const guardEventIds = [];
let mcp;
const request = async (path, { token, body, ...options } = {}) => {
  const response = await fetch(base + path, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
};
try {
  const deadline = Date.now() + 30_000;
  while (true) {
    try {
      const res = await fetch(base + '/health');
      if (res.ok) break;
    } catch {
      /* process may still be starting */
    }
    assert(child.exitCode === null, `API skončilo při startu: ${output}`);
    assert(Date.now() < deadline, `API se nespustilo: ${output}`);
    await new Promise((r) => setTimeout(r, 200));
  }
  const shared = requireApi('@eventos/shared');
  const login = await request('/auth/login', {
    method: 'POST',
    body: { email: 'organizator@eventos.local', password: 'eventos123' },
  });
  assert.equal(login.status, 201);
  shared.LoginResponseSchema.parse(login.data);
  const token = login.data.accessToken;
  await verifyCatalogSearch({ prisma, request, token, shared });
  await verifyReservations({ prisma, request, shared, requireApi });
  await verifyRegistrations({ prisma, request, shared });
  await verifyDemo({
    prisma,
    request,
    token,
    shared,
    seed: () => promisify(execFile)(process.execPath, seedArgs, { cwd: apiDir, env }),
  });
  assert.equal((await request('/rooms')).status, 401);
  assert.equal(
    (
      await request('/auth/login', {
        method: 'POST',
        body: { email: 'organizator@eventos.local', password: 'wrong' },
      })
    ).status,
    401,
  );
  for (const [email, role] of [
    ['admin@eventos.local', 'ADMIN'],
    ['spravce@eventos.local', 'SPACE_MANAGER'],
    ['organizator@eventos.local', 'ORGANIZER'],
    ['student@eventos.local', 'MEMBER'],
  ]) {
    const session = await request('/auth/login', { method: 'POST', body: { email, password: 'eventos123' } });
    assert.equal(session.status, 201, email);
    assert.equal(shared.LoginResponseSchema.parse(session.data).user.role, role);
    const me = await request('/auth/me', { token: session.data.accessToken });
    assert.equal(me.status, 200);
    assert.equal(shared.UserSchema.parse(me.data).role, role);
    assert.equal(
      (await request('/users', { token: session.data.accessToken })).status,
      role === 'ADMIN' ? 501 : 403,
    );
    // Event writes are implemented; approval/block endpoints still exercise their guarded 501 stubs.
    for (const [path, method, body, expected] of [
      ['/events', 'POST', { title: 'RBAC test event', expectedAttendees: 10 }, role !== 'MEMBER' ? 201 : 403],
      ['/events/missing', 'PATCH', { title: 'RBAC test change' }, role !== 'MEMBER' ? 404 : 403],
      ['/reservations/missing/approve', 'POST', {}, role === 'ADMIN' || role === 'SPACE_MANAGER' ? 501 : 403],
      ['/reservations/missing/reject', 'POST', {}, role === 'ADMIN' || role === 'SPACE_MANAGER' ? 501 : 403],
      ['/room-blocks/missing', 'DELETE', undefined, role === 'ADMIN' || role === 'SPACE_MANAGER' ? 501 : 403],
    ]) {
      const response = await request(path, { method, body, token: session.data.accessToken });
      if (path === '/events' && response.status === 201) guardEventIds.push(response.data.id);
      assert.equal(response.status, expected, `${role}: ${method} ${path}`);
      if (path === '/events' && expected === 201) {
        const created = shared.EventSchema.parse(response.data);
        assert.equal(created.organizerId, session.data.user.id);
        assert.equal(created.status, 'DRAFT');
      }
    }
  }
  assert.equal((await request('/reservations/missing/approve', { method: 'POST', body: {} })).status, 401);
  const memberEmail = `wp-b01-${randomUUID()}@eventos.local`;
  const registered = await request('/auth/register', {
    method: 'POST',
    body: { email: memberEmail.toUpperCase(), name: '  Nový člen  ', password: 'heslo1234', role: 'ADMIN' },
  });
  assert.equal(registered.status, 201);
  registeredUserId = registered.data?.user?.id;
  const member = shared.LoginResponseSchema.parse(registered.data);
  assert.equal(member.user.role, 'MEMBER');
  assert.equal(member.user.email, memberEmail);
  assert.equal(member.user.name, 'Nový člen');
  assert.equal(Object.hasOwn(registered.data.user, 'passwordHash'), false);
  assert.equal(
    (
      await request('/auth/register', {
        method: 'POST',
        body: { email: memberEmail, name: 'Duplikát', password: 'heslo1234' },
      })
    ).status,
    409,
  );
  const changed = await request('/auth/password', {
    method: 'POST',
    token: member.accessToken,
    body: { currentPassword: 'heslo1234', newPassword: 'noveheslo1' },
  });
  assert.equal(changed.status, 200);
  assert.equal(shared.UserSchema.parse(changed.data).id, registeredUserId);
  assert.equal(Object.hasOwn(changed.data, 'passwordHash'), false);
  assert.equal((await request('/auth/me', { token: member.accessToken })).status, 200);
  assert.equal(
    (
      await request('/auth/login', {
        method: 'POST',
        body: { email: memberEmail, password: 'noveheslo1' },
      })
    ).status,
    201,
  );
  assert.equal(
    (
      await request('/auth/password', {
        method: 'POST',
        token: member.accessToken,
        body: { currentPassword: 'spatneheslo', newPassword: 'jineheslo1' },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request('/auth/password', {
        method: 'POST',
        token: member.accessToken,
        body: { currentPassword: 'noveheslo1', newPassword: 'noveheslo1' },
      })
    ).status,
    400,
  );
  const boundary = 'ž'.repeat(36);
  const overlong = `${boundary}x`;
  assert.equal(Buffer.byteLength(boundary), 72);
  assert.equal(Buffer.byteLength(overlong), 73);
  const unicodeEmail = `wp-b01-utf8-${randomUUID()}@eventos.local`;
  const unicode = await request('/auth/register', {
    method: 'POST',
    body: { email: unicodeEmail, name: 'Unicode', password: boundary },
  });
  assert.equal(unicode.status, 201);
  extraUserIds.push(unicode.data.user.id);
  const hashBefore = (
    await prisma.user.findUniqueOrThrow({
      where: { id: unicode.data.user.id },
      select: { passwordHash: true },
    })
  ).passwordHash;
  assert.equal(
    (
      await request('/auth/password', {
        method: 'POST',
        token: unicode.data.accessToken,
        body: { currentPassword: boundary, newPassword: overlong },
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await prisma.user.findUniqueOrThrow({
        where: { id: unicode.data.user.id },
        select: { passwordHash: true },
      })
    ).passwordHash,
    hashBefore,
  );
  assert.equal(
    (await request('/auth/login', { method: 'POST', body: { email: unicodeEmail, password: boundary } }))
      .status,
    201,
  );
  const replaced = await request('/auth/password', {
    method: 'POST',
    token: unicode.data.accessToken,
    body: { currentPassword: boundary, newPassword: 'á'.repeat(8) },
  });
  assert.equal(replaced.status, 200);
  assert.equal(
    (await request('/auth/login', { method: 'POST', body: { email: unicodeEmail, password: boundary } }))
      .status,
    401,
  );
  assert.equal(
    (await request('/auth/login', { method: 'POST', body: { email: unicodeEmail, password: 'á'.repeat(8) } }))
      .status,
    201,
  );
  const bcrypt = requireApi('bcryptjs');
  const legacyEmail = `wp-b01-legacy-${randomUUID()}@eventos.local`;
  const legacy = await prisma.user.create({
    data: {
      email: legacyEmail,
      name: 'Legacy',
      passwordHash: await bcrypt.hash(overlong, 10),
      role: 'MEMBER',
    },
  });
  extraUserIds.push(legacy.id);
  const legacyLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: legacyEmail, password: overlong },
  });
  assert.equal(legacyLogin.status, 201);
  assert.equal(
    (
      await request('/auth/password', {
        method: 'POST',
        token: legacyLogin.data.accessToken,
        body: { currentPassword: overlong, newPassword: boundary },
      })
    ).status,
    400,
  );
  assert.equal(
    (await prisma.user.findUniqueOrThrow({ where: { id: legacy.id }, select: { passwordHash: true } }))
      .passwordHash,
    legacy.passwordHash,
  );
  const rooms = await request('/rooms?buildingCode=J&minCapacity=100', { token });
  assert.equal(rooms.status, 200);
  assert(rooms.data.length);
  assert(rooms.data.every((r) => r.capacity >= 100 && r.buildingCode === 'J'));
  rooms.data.forEach((r) => shared.RoomSchema.parse(r));
  const j1 = rooms.data.find((r) => r.code === 'J1');
  assert(j1);
  const interval = '?from=2026-11-18T00%3A00%3A00Z&to=2026-11-19T00%3A00%3A00Z';
  const occupancy = await request(`/rooms/${j1.id}/occupancy${interval}`, { token });
  shared.OccupancyResponseSchema.parse(occupancy.data);
  assert(occupancy.data.coverage.verified);
  assert.equal(occupancy.data.coverage.source, 'FIXTURE');
  assert(occupancy.data.items.some((i) => i.kind === 'SCHEDULE'));
  assert(occupancy.data.items.some((i) => i.kind === 'RESERVATION'));
  const unknown = await prisma.room.findFirstOrThrow({ where: { scheduleCoveredFrom: null } });
  assert.equal(
    (await request(`/rooms/${unknown.id}/occupancy${interval}`, { token })).data.coverage.verified,
    false,
  );
  assert.equal(
    (await request(`/rooms/${j1.id}/occupancy?from=2026-11-19T00:00:00Z&to=2026-11-18T00:00:00Z`, { token }))
      .status,
    400,
  );
  const listed = await request('/events', { token });
  assert.equal(listed.status, 200);
  assert(listed.data.items.some((event) => event.title === 'Hackathon FIM 2026'));
  listed.data.items.forEach((event) => shared.EventSchema.parse(event));
  assert.equal((await request('/users', { token })).status, 403);
  organizer = await prisma.user.findUniqueOrThrow({ where: { email: 'organizator@eventos.local' } });
  originalRole = organizer.role;
  await prisma.user.update({ where: { id: organizer.id }, data: { role: 'MEMBER' } });
  assert.equal(
    (
      await request('/events', {
        method: 'POST',
        token,
        body: { title: 'Forbidden event', expectedAttendees: 10 },
      })
    ).status,
    403,
    'Starý token nesmí zachovat odebranou roli.',
  );
  await prisma.user.update({ where: { id: organizer.id }, data: { role: originalRole } });
  const swagger = await request('/docs-json');
  assert.equal(swagger.status, 200);
  for (const contract of shared.ApiContracts) {
    const operation = swagger.data.paths['/api' + contract.path]?.[contract.method];
    assert(operation, `OpenAPI: ${contract.method} ${contract.path}`);
    if (contract.request)
      assert(
        operation.requestBody?.content['application/json'].schema.properties,
        'Chybí schéma request body.',
      );
  }
  const suffix = randomUUID();
  const building = await prisma.building.findFirstOrThrow();
  const room = await prisma.room.create({
    data: {
      buildingId: building.id,
      code: `test-${suffix}`,
      capacity: 10,
      type: 'Integration',
      source: 'LOCAL',
    },
  });
  roomId = room.id;
  const event = await prisma.event.create({
    data: { title: `Integration ${suffix}`, expectedAttendees: 10, organizerId: organizer.id },
  });
  eventId = event.id;
  const data = {
    roomId,
    eventId,
    startsAt: new Date('2026-12-01T10:00:00Z'),
    endsAt: new Date('2026-12-01T11:00:00Z'),
    status: 'CONFIRMED',
    requestedById: organizer.id,
  };
  const race = await Promise.allSettled([
    prisma.reservation.create({ data }),
    prisma.reservation.create({ data }),
  ]);
  assert.equal(
    race.filter((r) => r.status === 'fulfilled').length,
    1,
    'Dvě souběžné kolidující rezervace smějí uspět právě jednou.',
  );
  await prisma.reservation.create({
    data: { ...data, startsAt: data.endsAt, endsAt: new Date('2026-12-01T12:00:00Z') },
  });
  await assert.rejects(() =>
    prisma.reservation.create({
      data: { ...data, startsAt: data.endsAt, endsAt: data.startsAt, status: 'CANCELLED' },
    }),
  );
  await prisma.reservation.create({ data: { ...data, status: 'CANCELLED' } });
  const privateOccupancy = await request(
    `/rooms/${roomId}/occupancy?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z`,
    { token },
  );
  assert(
    privateOccupancy.data.items.every((item) => item.title === 'Rezervováno'),
    'Obsazenost nesmí prozradit obsah cizího draftu.',
  );
  await prisma.room.update({
    where: { id: roomId },
    data: {
      scheduleSource: 'LIVE',
      scheduleSyncedAt: new Date(),
      scheduleCoveredFrom: new Date('2026-12-01T00:00:00Z'),
      scheduleCoveredTo: new Date('2026-12-02T00:00:00Z'),
    },
  });
  const dayPath = `/rooms/${roomId}/occupancy?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z`;
  assert.equal((await request(dayPath, { token })).data.coverage.verified, true);
  const createdEvent = await request('/events', {
    method: 'POST',
    token,
    body: { title: `API akce ${suffix}`, expectedAttendees: 10, visibility: 'INTERNAL' },
  });
  assert.equal(createdEvent.status, 201, JSON.stringify(createdEvent.data));
  apiEventId = createdEvent.data.id;
  assert.equal(createdEvent.data.status, 'DRAFT');
  assert.equal(createdEvent.data.organizerId, organizer.id);
  const studentLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'student@eventos.local', password: 'eventos123' },
  });
  const studentToken = studentLogin.data.accessToken;
  assert.equal((await request(`/events/${apiEventId}`, { token: studentToken })).status, 404);
  const managerLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'spravce@eventos.local', password: 'eventos123' },
  });
  assert.equal((await request(`/events/${apiEventId}/publish`, { method: 'POST', token })).status, 409);
  await prisma.reservation.create({
    data: {
      eventId: apiEventId,
      roomId,
      startsAt: new Date('2026-12-01T15:00:00.000Z'),
      endsAt: new Date('2026-12-01T16:00:00.000Z'),
      status: 'CONFIRMED',
      requestedById: organizer.id,
    },
  });
  const publishedEvent = await request(`/events/${apiEventId}/publish`, { method: 'POST', token });
  assert.equal(publishedEvent.status, 201, JSON.stringify(publishedEvent.data));
  assert.equal(publishedEvent.data.status, 'PUBLISHED');
  assert.equal((await request(`/events/${apiEventId}`, { token: studentToken })).status, 404);
  assert.equal(
    (await request(`/events/${apiEventId}`, { token: managerLogin.data.accessToken })).status,
    200,
  );
  assert.equal(
    (
      await request(`/events/${apiEventId}`, {
        method: 'PATCH',
        token: managerLogin.data.accessToken,
        body: { title: 'Cizí úprava' },
      })
    ).status,
    403,
  );
  const cancelledEvent = await request(`/events/${apiEventId}/cancel`, { method: 'POST', token });
  assert.equal(cancelledEvent.status, 201);
  assert.equal(cancelledEvent.data.status, 'CANCELLED');
  assert.equal((await prisma.reservation.findFirst({ where: { eventId: apiEventId } })).status, 'CANCELLED');
  assert(
    (await prisma.auditLog.count({
      where: { entityType: 'Event', entityId: apiEventId, actorType: 'USER' },
    })) >= 3,
  );
  const dashboard = await request('/me/dashboard', { token });
  assert.equal(dashboard.status, 200);
  shared.DashboardSchema.parse(dashboard.data);
  await verifyEvents({ prisma, request, token, shared, organizer, roomId });
  await verifyCalendar({ prisma, request, token, shared, roomId });
  await prisma.room.update({
    where: { id: roomId },
    data: { scheduleSyncedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
  });
  assert.equal(
    (await request(dayPath, { token })).data.coverage.verified,
    false,
    'Starý LIVE rozvrh nesmí potvrzovat dostupnost.',
  );
  await prisma.roomBlock.create({
    data: {
      roomId,
      startsAt: data.startsAt,
      endsAt: data.endsAt,
      reason: 'Integration block',
      createdById: organizer.id,
    },
  });
  assert((await request(dayPath, { token })).data.items.some((item) => item.kind === 'BLOCK'));
  const { withResourceLocks } = requireApi('./dist/common/prisma/resource-locks.js');
  const lockedData = {
    ...data,
    startsAt: new Date('2026-12-01T13:00:00Z'),
    endsAt: new Date('2026-12-01T14:00:00Z'),
  };
  const reserve = () =>
    withResourceLocks(prisma, [`room:${roomId}`, `event:${eventId}`, `room:${roomId}`], async (tx) => {
      const occupied = await tx.reservation.count({
        where: {
          roomId,
          startsAt: { lt: lockedData.endsAt },
          endsAt: { gt: lockedData.startsAt },
          status: { in: ['PENDING', 'CONFIRMED'] },
        },
      });
      if (occupied) return 'OCCUPIED';
      await tx.reservation.create({ data: lockedData });
      return 'CREATED';
    });
  assert.deepEqual(
    (await Promise.all([reserve(), reserve()])).sort(),
    ['CREATED', 'OCCUPIED'],
    'Společný transakční zámek musí serializovat kontrolu a zápis.',
  );
  await verifyAvailability({ prisma, request, token, organizer, shared, requireApi });
  await verifyCatalog({ prisma, request, token, shared, requireApi });
  await verifySchedules({ prisma, request, token, organizer, requireApi });
  await verifySyncRuns({ prisma, request, requireApi, shared, source: syncSource });
  const requireMcp = createRequire(resolve(root, 'apps/mcp/package.json'));
  const { Client } = await import(
    pathToFileURL(requireMcp.resolve('@modelcontextprotocol/sdk/client/index.js')).href
  );
  const { StdioClientTransport } = await import(
    pathToFileURL(requireMcp.resolve('@modelcontextprotocol/sdk/client/stdio.js')).href
  );
  mcp = new Client({ name: 'integration', version: '1.0.0' });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve(root, 'apps/mcp/dist/server.js')],
    env: { EVENTOS_API_URL: base, EVENTOS_TOKEN: token },
    stderr: 'pipe',
  });
  await mcp.connect(transport);
  const tools = await mcp.listTools();
  assert.deepEqual(tools.tools.map((tool) => tool.name).sort(), [
    'check_conflicts',
    'find_available_rooms',
    'get_event',
    'get_room_detail',
    'get_room_schedule',
    'list_buildings',
    'list_events',
    'list_my_reservations',
    'search_rooms',
  ]);
  const buildings = await mcp.callTool({ name: 'list_buildings', arguments: {} });
  assert(!buildings.isError);
  const schedule = await mcp.callTool({
    name: 'get_room_schedule',
    arguments: { roomId: j1.id, from: '2026-11-18T00:00:00Z', to: '2026-11-19T00:00:00Z' },
  });
  assert(!schedule.isError);
  const result = JSON.parse(schedule.content[0].text);
  assert(result.coverage.verified);
  await prisma.reservation.updateMany({
    where: { eventId: apiEventId, requestedById: organizer.id },
    data: { note: 'Soukromá poznámka pořadatele' },
  });
  const manager = await prisma.user.findUniqueOrThrow({ where: { email: 'spravce@eventos.local' } });
  const foreignEvent = await prisma.event.create({
    data: {
      title: 'Cizí akce pro žadatele',
      expectedAttendees: 5,
      organizerId: manager.id,
      status: 'PUBLISHED',
      visibility: 'INTERNAL',
    },
  });
  foreignEventId = foreignEvent.id;
  await prisma.reservation.create({
    data: {
      eventId: foreignEvent.id,
      roomId,
      startsAt: new Date('2026-12-01T11:00:00.000Z'),
      endsAt: new Date('2026-12-01T12:00:00.000Z'),
      status: 'CONFIRMED',
      requestedById: organizer.id,
      note: 'Poznámka žadatele na cizí akci',
    },
  });
  const ownEvents = await mcp.callTool({ name: 'list_events', arguments: { mine: true, q: suffix } });
  assert(!ownEvents.isError, ownEvents.content?.[0]?.text);
  const ownPage = JSON.parse(ownEvents.content[0].text);
  assert.equal(ownPage.items.filter((item) => item.id === apiEventId).length, 1);
  assert(ownPage.items.every((item) => item.id !== foreignEventId));
  const ownDetail = await mcp.callTool({ name: 'get_event', arguments: { eventId: apiEventId } });
  assert(!ownDetail.isError, ownDetail.content?.[0]?.text);
  const ownBody = JSON.parse(ownDetail.content[0].text);
  assert.equal(ownBody.organizerId, organizer.id);
  assert(ownBody.reservations.some((item) => item.note === 'Soukromá poznámka pořadatele'));
  studentMcp = new Client({ name: 'integration-student', version: '1.0.0' });
  await studentMcp.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve(root, 'apps/mcp/dist/server.js')],
      env: { EVENTOS_API_URL: base, EVENTOS_TOKEN: studentToken },
      stderr: 'pipe',
    }),
  );
  const foreignDetail = await studentMcp.callTool({ name: 'get_event', arguments: { eventId: apiEventId } });
  assert(foreignDetail.isError);
  assert(foreignDetail.content[0].text.includes('404'));
  assert(!foreignDetail.content[0].text.includes('Soukromá poznámka pořadatele'));
  const mine = await mcp.callTool({ name: 'list_my_reservations', arguments: {} });
  assert(!mine.isError, mine.content?.[0]?.text);
  const lists = JSON.parse(mine.content[0].text);
  assert(lists.organized.some((item) => item.eventId === apiEventId));
  assert(lists.organized.every((item) => item.eventId !== foreignEventId));
  assert(lists.requested.some((item) => item.eventId === apiEventId));
  assert(lists.requested.some((item) => item.eventId === foreignEventId && item.note.includes('cizí akci')));
  await verifyAiPoc({ root, base, token, prisma, request });
  await verifyAiHttp({ root, base, token, prisma, request, env, shared, requireApi });
  console.log(
    `Integrace OK: dvojí seed (${first[2]} výskytů), skutečné API, oprávnění, ${shared.ApiContracts.length} OpenAPI kontraktů, DB souběh a 9 MCP tools.`,
  );
} finally {
  await syncSource.close();
  if (studentMcp) await studentMcp.close();
  if (mcp) await mcp.close();
  child.kill();
  await new Promise((done) => {
    if (child.exitCode !== null) done();
    else {
      child.once('exit', done);
      setTimeout(done, 2000).unref();
    }
  });
  if (organizer && originalRole)
    await prisma.user.update({ where: { id: organizer.id }, data: { role: originalRole } });
  if (foreignEventId) await prisma.event.delete({ where: { id: foreignEventId } });
  if (apiEventId) await prisma.event.delete({ where: { id: apiEventId } });
  await prisma.event.deleteMany({ where: { id: { in: guardEventIds } } });
  if (registeredUserId) await prisma.user.delete({ where: { id: registeredUserId } }).catch(() => undefined);
  for (const id of extraUserIds) await prisma.user.delete({ where: { id } }).catch(() => undefined);
  if (eventId) await prisma.event.delete({ where: { id: eventId } });
  if (roomId) await prisma.room.delete({ where: { id: roomId } });
  await prisma.$disconnect();
}
