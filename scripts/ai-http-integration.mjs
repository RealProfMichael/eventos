import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

/** Controlled provider SSE → real backend chat → real MCP HTTP → real REST → PostgreSQL. */
export async function verifyAiHttp({ root, base, token, prisma, request, env, shared, requireApi }) {
  const { readSseJson } = requireApi('@eventos/ai-core');
  const { startMcpHttp } = await import(pathToFileURL(resolve(root, 'apps/mcp/dist/http.js')).href);
  const mcp = await startMcpHttp({ baseUrl: base, port: 0 });
  const seenTokens = new Set();
  mcp.prependListener('request', (req) => {
    seenTokens.add(req.headers.authorization);
  });
  const tokens = [token];
  const failures = [];
  const prompts = [];
  let cancelled = false;
  const proposals = [];
  const drafts = [];
  const counts = () =>
    Promise.all([
      prisma.event.count(),
      prisma.reservation.count(),
      prisma.registration.count(),
      prisma.aiAction.count(),
    ]);
  const before = await counts();
  const building = await prisma.building.create({
    data: { code: `HTTP-AI-${randomUUID()}`, name: 'AI HTTP fixture', source: 'LOCAL' },
  });
  const fit = await prisma.room.create({
    data: {
      buildingId: building.id,
      code: 'fit',
      type: 'AI HTTP',
      capacity: 60,
      note: 'PRIVATE_MODEL_ROOM_NOTE',
      source: 'LOCAL',
      scheduleSource: 'FIXTURE',
      scheduleSyncedAt: new Date(),
      scheduleCoveredFrom: new Date('2026-11-18T00:00:00Z'),
      scheduleCoveredTo: new Date('2026-11-19T00:00:00Z'),
    },
  });
  const blockOwner = await prisma.user.findUniqueOrThrow({ where: { email: 'spravce@eventos.local' } });
  await prisma.roomBlock.create({
    data: {
      roomId: fit.id,
      createdById: blockOwner.id,
      startsAt: new Date('2026-11-18T07:00:00.000Z'),
      endsAt: new Date('2026-11-18T08:00:00.000Z'),
      reason: 'PRIVATE_MODEL_BLOCK_REASON',
    },
  });
  await prisma.room.create({
    data: { buildingId: building.id, code: 'unknown', type: 'AI HTTP', capacity: 60, source: 'LOCAL' },
  });
  const expectedArgs = {
    minCapacity: 50,
    buildingCodes: [building.code],
    windowStart: '2026-11-18T12:00:00.000Z',
    windowEnd: '2026-11-18T15:00:00.000Z',
  };
  const uncoveredArgs = {
    ...expectedArgs,
    windowStart: '2026-11-20T12:00:00.000Z',
    windowEnd: '2026-11-20T15:00:00.000Z',
  };
  const fixture = createServer(async (req, res) => {
    try {
      assert.equal(req.headers['x-goog-api-key'], 'controlled-http-key');
      assert.equal(req.headers.authorization, undefined);
      assert(req.url.includes(':streamGenerateContent?alt=sse'));
      let raw = '';
      for await (const chunk of req) raw += chunk.toString();
      assert(
        tokens.every((value) => !raw.includes(value)),
        'User token must not reach provider',
      );
      assert(!raw.includes('PRIVATE_MODEL_ROOM_NOTE'));
      assert(!raw.includes('PRIVATE_MODEL_BLOCK_REASON'));
      const data = JSON.parse(raw);
      const system = data.systemInstruction.parts[0].text;
      assert(system.includes('coverage.source'));
      assert(system.includes('zdroj není ve výsledku uveden'));
      assert(system.includes('neodvozuj z katalogu'));
      prompts.push(data);
      const message = data.contents.filter((entry) => entry.role === 'user' && entry.parts[0].text).at(-1)
        .parts[0].text;
      if (message.includes('KVOTA')) {
        res.writeHead(429);
        res.end('secret-upstream-error');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (parts, finishReason) =>
        res.write(
          `data: ${JSON.stringify({ candidates: [{ content: { role: 'model', parts }, ...(finishReason ? { finishReason } : {}) }] })}\n\n`,
        );
      if (message.includes('CEKEJ')) {
        send([{ text: 'Čekám' }]);
        res.once('close', () => {
          cancelled = true;
        });
        return;
      }
      const reply = data.contents.at(-1).parts[0].functionResponse;
      const call = (name, args) =>
        send(
          [{ functionCall: { id: 'call-1', name, args }, thoughtSignature: 'controlled-signature' }],
          'STOP',
        );
      if (message.includes('SANITACE') && !reply) {
        call('get_room_schedule', {
          roomId: fit.id,
          from: '2026-11-18T06:00:00.000Z',
          to: '2026-11-18T09:00:00.000Z',
        });
      } else if (message.includes('SANITACE') && reply?.name === 'get_room_schedule') {
        assert.equal(reply.response.result.items[0].title, 'Provozní blokace');
        call('get_room_detail', { roomId: fit.id });
      } else if (message.includes('SANITACE') && reply?.name === 'get_room_detail') {
        assert.equal(reply.response.result.note, null);
        send([{ text: 'Obsazenost ověřena.' }], 'STOP');
      } else if (message.includes('NAVRH')) {
        if (!reply)
          call('propose_event_draft', { title: 'Ověření konceptu asistenta', expectedAttendees: 12 });
        else send([{ text: 'Koncept čeká na potvrzení v kartě.' }], 'STOP');
      } else if (message.includes('ZAPIS')) call('create_event', {});
      else if (message.includes('LIMIT')) call('list_buildings', {});
      else if (!reply && message.includes('PRAZDNE')) call('find_available_rooms', uncoveredArgs);
      else if (!reply && message.includes('CAS'))
        call('resolve_local_time', { date: '2026-11-18', from: '13:00', to: '16:00' });
      else if (!reply && message.includes('DST'))
        call('resolve_local_time', { date: '2026-10-25', from: '02:30', to: '04:00' });
      else if (!reply) call('list_buildings', {});
      else if (reply.name === 'resolve_local_time') {
        assert.deepEqual(reply.response.result, {
          startsAt: expectedArgs.windowStart,
          endsAt: expectedArgs.windowEnd,
        });
        call('find_available_rooms', expectedArgs);
      } else {
        const answer = JSON.stringify(reply.response.result);
        const half = Math.floor(answer.length / 2);
        send([{ text: answer.slice(0, half) }]);
        await new Promise((done) => setTimeout(done, 10));
        send([{ text: answer.slice(half) }], 'STOP');
      }
      res.end();
    } catch (error) {
      failures.push(error instanceof Error ? error.message : 'fixture failed');
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  fixture.listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  await new Promise((done) => probe.close(done));
  const child = spawn(
    process.execPath,
    ['--import', pathToFileURL(resolve(root, 'scripts/ai-http-test-bootstrap.mjs')).href, 'dist/main.js'],
    {
      cwd: resolve(root, 'apps/api'),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...env,
        NODE_ENV: 'test',
        PORT: String(port),
        AI_PROVIDER: 'google',
        AI_MODEL: 'gemini-test',
        GOOGLE_GENERATIVE_AI_API_KEY: 'controlled-http-key',
        AI_DRAFT_PROPOSALS_ENABLED: 'true',
        MCP_URL: `http://127.0.0.1:${mcp.address().port}/mcp`,
        AI_HTTP_TEST_PROVIDER_URL: `http://127.0.0.1:${fixture.address().port}`,
      },
    },
  );
  let output = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => {
      output = (output + chunk.toString()).slice(-4000);
    });
  const aiBase = `http://127.0.0.1:${port}/api`;
  const send = (body, bearer = token, signal = AbortSignal.timeout(20_000)) =>
    fetch(`${aiBase}/ai/chat`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${bearer}` },
      body: JSON.stringify(body),
    });
  const collect = async (body, bearer = token) => {
    const response = await send(body, bearer);
    assert.equal(response.status, 200);
    assert(response.headers.get('content-type').includes('text/event-stream'));
    const events = [];
    for await (const raw of readSseJson(response, AbortSignal.timeout(20_000), 520 * 1024))
      events.push(shared.AiStreamEventSchema.parse(raw));
    assert.equal(events.at(-1).type, 'done');
    assert.equal(events.filter((event) => event.type === 'done').length, 1);
    return events;
  };
  try {
    const { connectHttpReadTools } = requireApi('./dist/modules/ai/mcp-http-tools.js');
    await assert.rejects(
      connectHttpReadTools(
        `http://127.0.0.1:${mcp.address().port}/mcp`,
        'invalid-token',
        AbortSignal.timeout(3000),
      ),
      { code: 'MCP_CONNECT_FAILED' },
    );
    assert.equal(
      (await request('/ai/chat', { method: 'POST', token, body: { message: 'Budovy?' } })).status,
      503,
      'Missing provider key must be an explicit configuration error',
    );
    const deadline = Date.now() + 30_000;
    while (true) {
      try {
        if ((await fetch(`${aiBase}/health`)).ok) break;
      } catch {
        /* startup */
      }
      assert(child.exitCode === null && Date.now() < deadline, `AI API startup failed: ${output}`);
      await new Promise((done) => setTimeout(done, 100));
    }
    assert.equal((await send({ message: 'test' }, 'invalid')).status, 401);
    assert.equal((await send({ message: '   ' })).status, 400);
    assert.equal((await send({ message: 'test', conversationId: 'bad' })).status, 400);
    assert.equal(prompts.length, 0);
    const member = await request('/auth/login', {
      method: 'POST',
      body: { email: 'student@eventos.local', password: 'eventos123' },
    });
    tokens.push(member.data.accessToken);
    const [a, b] = await Promise.all([
      collect({ message: 'PRIV-A budovy' }),
      collect({ message: 'PRIV-B budovy' }, member.data.accessToken),
    ]);
    assert(!a.some((event) => event.type === 'error'));
    assert(!b.some((event) => event.type === 'error'));
    assert(
      seenTokens.has(`Bearer ${token}`) && seenTokens.has(`Bearer ${member.data.accessToken}`),
      'Both identities must reach real MCP',
    );
    for (const prompt of prompts) {
      const text = JSON.stringify(prompt.contents);
      assert(!(text.includes('PRIV-A') && text.includes('PRIV-B')), 'Sessions must not share histories');
      assert(prompt.systemInstruction.parts[0].text.includes('Tento kalendářní týden'));
    }
    const id = a.at(-1).conversationId;
    assert.equal((await send({ message: 'cizí', conversationId: id }, member.data.accessToken)).status, 404);
    const followup = await collect({ message: 'další budovy', conversationId: id });
    assert.equal(followup.at(-1).conversationId, id);
    assert(prompts.at(-1).contents.some((entry) => entry.parts[0].text?.includes('PRIV-A')));
    const time = await collect({
      message: 'CAS: místnost pro 50 lidí dne 18. 11. 2026 od 13:00 do 16:00 Praha',
    });
    const search = time.find((event) => event.type === 'tool' && event.name === 'find_available_rooms');
    assert(search);
    const manual = await request('/availability/search', { method: 'POST', token, body: expectedArgs });
    assert.equal(manual.data.items[0].room.note, 'PRIVATE_MODEL_ROOM_NOTE');
    const publicAvailability = {
      ...manual.data,
      items: manual.data.items.map((item) => ({
        ...item,
        room: { ...item.room, note: null, department: null },
      })),
    };
    assert.deepEqual(search.result, publicAvailability);
    assert.equal(search.result.summary.unverifiedRooms, 1);
    assert.equal(search.result.items[0].coverage.source, 'FIXTURE');
    assert.deepEqual(
      JSON.parse(
        time
          .filter((event) => event.type === 'text')
          .map((event) => event.delta)
          .join(''),
      ),
      publicAvailability,
    );
    const uncovered = await collect({ message: 'PRAZDNE: hledání mimo ověřené pokrytí' });
    assert(!uncovered.some((event) => event.type === 'error'));
    const uncoveredManual = await request('/availability/search', {
      method: 'POST',
      token,
      body: uncoveredArgs,
    });
    assert.equal(uncoveredManual.status, 200);
    assert.deepEqual(uncoveredManual.data, {
      items: [],
      summary: { matchingRooms: 2, verifiedRooms: 0, unverifiedRooms: 2, availableRooms: 0 },
    });
    assert.deepEqual(
      uncovered.find((event) => event.type === 'tool' && event.name === 'find_available_rooms').result,
      uncoveredManual.data,
    );
    assert.deepEqual(
      JSON.parse(
        uncovered
          .filter((event) => event.type === 'text')
          .map((event) => event.delta)
          .join(''),
      ),
      uncoveredManual.data,
      'Source-less evidence must reach SSE unchanged; the controlled provider is not proof of live wording.',
    );
    for (const message of ['ZAPIS', 'LIMIT', 'KVOTA', 'DST']) {
      const events = await collect({ message });
      assert.equal(events.filter((event) => event.type === 'error').length, 1, message);
      assert(!JSON.stringify(events).includes('secret-upstream-error'));
    }
    const abort = new AbortController();
    const waiting = await send({ message: 'CEKEJ' }, token, abort.signal);
    const reader = waiting.body.getReader();
    await reader.read();
    assert.equal((await send({ message: 'souběh' })).status, 429);
    abort.abort();
    await reader.cancel().catch(() => undefined);
    for (let n = 0; n < 50 && !cancelled; n++) await new Promise((done) => setTimeout(done, 20));
    assert(cancelled, 'Disconnect must cancel the upstream model stream');
    await new Promise((done) => setTimeout(done, 100));
    assert(!(await collect({ message: 'po přerušení budovy' })).some((event) => event.type === 'error'));
    assert.deepEqual(await counts(), before, 'Read assistant must not mutate business tables');
    const sanitized = await collect({ message: 'SANITACE rozvrhu a detailu' });
    assert(sanitized.some((event) => event.type === 'text' && event.delta.includes('Obsazenost ověřena.')));
    const decide = async (id, action, bearer = token) => {
      const response = await fetch(`${aiBase}/ai/actions/${id}/${action}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${bearer}` },
      });
      return { status: response.status, data: await response.json() };
    };
    let draftConversation;
    const propose = async () => {
      const events = await collect({
        message: 'NAVRH konceptu pro 12 lidí',
        conversationId: draftConversation,
      });
      assert(!events.some((event) => event.type === 'error'));
      draftConversation = events.at(-1).conversationId;
      const action = events.find((event) => event.type === 'action')?.action;
      assert(action);
      proposals.push(action.id);
      assert.equal(action.status, 'PROPOSED');
      return action;
    };
    const denied = await collect({ message: 'NAVRH konceptu pro 12 lidí' }, member.data.accessToken);
    assert(denied.some((event) => event.type === 'error'));
    assert(!denied.some((event) => event.type === 'action'));
    const pending = await propose();
    assert.equal(await prisma.event.count(), before[0]);
    assert.equal((await decide(pending.id, 'confirm', member.data.accessToken)).status, 404);
    const [first, replay] = await Promise.all([decide(pending.id, 'confirm'), decide(pending.id, 'confirm')]);
    assert.equal(first.status, 200, JSON.stringify(first.data));
    assert.equal(replay.status, 200, JSON.stringify(replay.data));
    const saved = shared.AiActionSchema.parse(first.data);
    assert.equal(saved.status, 'EXECUTED');
    const eventId = saved.result.eventId;
    drafts.push(eventId);
    assert.deepEqual(saved, shared.AiActionSchema.parse(replay.data));
    const event = await prisma.event.findUniqueOrThrow({ where: { id: eventId } });
    assert.equal(event.status, 'DRAFT');
    assert.equal(event.registrationOpen, false);
    assert.equal(await prisma.event.count(), before[0] + 1);
    const logs = await prisma.auditLog.findMany({ where: { entityId: event.id } });
    assert.deepEqual(
      logs.map(({ actorId, actorType }) => [actorId, actorType]),
      [[event.organizerId, 'AI']],
    );
    const withdrawn = await propose();
    assert.equal((await decide(withdrawn.id, 'cancel')).data.status, 'CANCELLED');
    assert.equal((await decide(withdrawn.id, 'confirm')).data.status, 'CANCELLED');
    const expired = await propose();
    await prisma.aiAction.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await decide(expired.id, 'confirm')).data.status, 'EXPIRED');
    assert.equal(await prisma.event.count(), before[0] + 1);
    assert.deepEqual(failures, []);
    console.log(
      'AI HTTP integration OK: real MCP/REST/DB, SSE, local time, coverage, identity isolation, history, no writes, limits and cancellation. Provider is controlled, not live Gemini.',
    );
    console.log(
      'AI koncept OK: controlled Gemini protocol, role and owner guards, no event before confirmation, idempotent parallel confirmation, cancellation, expiry and authenticated AI audit.',
    );
  } finally {
    child.kill();
    await Promise.race([
      once(child, 'exit').catch(() => undefined),
      new Promise((done) => setTimeout(done, 2000)),
    ]);
    mcp.closeAllConnections();
    fixture.closeAllConnections();
    await Promise.all([new Promise((done) => mcp.close(done)), new Promise((done) => fixture.close(done))]);
    await prisma.auditLog.deleteMany({ where: { entityId: { in: drafts } } });
    await prisma.event.deleteMany({ where: { id: { in: drafts } } });
    await prisma.aiAction.deleteMany({ where: { id: { in: proposals } } });
    await prisma.room.deleteMany({ where: { buildingId: building.id } });
    await prisma.building.delete({ where: { id: building.id } });
  }
}
