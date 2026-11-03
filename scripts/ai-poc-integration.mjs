import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

/** Real HTTP provider fixture → adapter → actual MCP stdio → actual API → PostgreSQL.
 * The fixture is deliberately deterministic. This is NOT a live Gemini/key verification.
 */
export async function verifyAiPoc({ root, base, token, prisma, request }) {
  const writeCounts = () =>
    Promise.all([
      prisma.event.count(),
      prisma.reservation.count(),
      prisma.registration.count(),
      prisma.aiAction.count(),
    ]);
  const beforeWrites = await writeCounts();
  const load = (file) => import(pathToFileURL(resolve(root, 'apps/mcp/dist/ai', file)).href);
  const { GeminiProvider } = await load('gemini-provider.js');
  const { runReadAssistant } = await load('read-assistant.js');
  const { connectLocalMcp } = await load('mcp-read-tools.js');
  const clients = [];
  const code = `AI-${randomUUID()}`;
  const building = await prisma.building.create({ data: { code, name: 'AI PoC test', source: 'LOCAL' } });
  const windowStart = '2026-12-01T09:00:00Z';
  const windowEnd = '2026-12-01T10:00:00Z';
  const from = new Date('2026-12-01T00:00:00Z');
  const to = new Date('2026-12-02T00:00:00Z');
  const makeRoom = (code, coverage) =>
    prisma.room.create({
      data: {
        buildingId: building.id,
        code,
        capacity: 60,
        source: 'LOCAL',
        type: 'AI-test',
        ...coverage,
      },
    });
  const verified = await makeRoom('fit', {
    scheduleSource: 'FIXTURE',
    scheduleSyncedAt: new Date(),
    scheduleCoveredFrom: from,
    scheduleCoveredTo: to,
  });
  const unknown = await makeRoom('unknown', {});
  const input = { minCapacity: 50, windowStart, windowEnd, buildingCodes: [code], limit: 5 };
  const modelInputs = [];
  const fixtureErrors = [];
  const fixture = createServer(async (req, res) => {
    try {
      assert.equal(req.headers['x-goog-api-key'], 'controlled-test-key');
      assert.equal(req.headers.authorization, undefined, 'EventOS token must not reach LLM provider');
      let raw = '';
      for await (const chunk of req) raw += chunk.toString();
      assert(!raw.includes(token));
      const data = JSON.parse(raw);
      assert(data.systemInstruction.parts[0].text.includes('zdroj není ve výsledku uveden'));
      modelInputs.push(data);
      assert.equal(data.tools[0].functionDeclarations.length, 6);
      const first = data.contents[0].parts[0].text;
      const followup = data.contents.length > 1;
      let parts;
      if (!followup) {
        const plan = JSON.parse(first);
        parts = [
          {
            thoughtSignature: 'opaque-test-signature',
            functionCall: {
              id: 'read-1',
              name: plan.name,
              args: plan.args,
            },
          },
        ];
      } else {
        assert.equal(data.contents[1].parts[0].thoughtSignature, 'opaque-test-signature');
        const response = data.contents[2].parts[0].functionResponse;
        assert.equal(response.id, 'read-1');
        const result = response.response.result;
        // The fixture only reflects actual tool data, it does not simulate free-room logic.
        parts = [{ text: JSON.stringify(result) }];
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts }, finishReason: 'STOP' }] }));
    } catch (error) {
      fixtureErrors.push(error);
      res.writeHead(500).end();
    }
  });
  try {
    await new Promise((done) => fixture.listen(0, '127.0.0.1', done));
    const fixtureUrl = `http://127.0.0.1:${fixture.address().port}`;
    const connect = async (accessToken) => {
      const client = await connectLocalMcp(
        {
          ...process.env,
          EVENTOS_API_URL: base,
          EVENTOS_TOKEN: accessToken,
          GOOGLE_GENERATIVE_AI_API_KEY: 'must-not-reach-mcp',
        },
        resolve(root, 'apps/mcp/dist/server.js'),
      );
      clients.push(client);
      return client;
    };
    const client = await connect(token);
    const provider = new GeminiProvider({
      apiKey: 'controlled-test-key',
      model: 'gemini-test',
      fetch: (_url, options) => fetch(fixtureUrl, options),
    });
    const run = (tools, name, args) =>
      runReadAssistant({
        message: JSON.stringify({ name, args }),
        provider,
        tools,
      });
    const result = await run(client.tools, 'find_available_rooms', input);
    assert(result.hasToolEvidence);
    const manual = await request('/availability/search', { method: 'POST', token, body: input });
    assert.equal(manual.status, 200);
    assert.deepEqual(JSON.parse(result.text), manual.data);
    assert.deepEqual(result.reads[0].result, manual.data);
    assert.equal(manual.data.summary.unverifiedRooms, 1);
    assert.equal(manual.data.items.length, 1);
    assert.equal(manual.data.items[0].room.id, verified.id);
    assert.equal(manual.data.items[0].coverage.source, 'FIXTURE');

    const conflictInput = { roomId: unknown.id, startsAt: windowStart, endsAt: windowEnd };
    const conflict = await run(client.tools, 'check_conflicts', conflictInput);
    assert.equal(JSON.parse(conflict.text).ok, false);
    assert(JSON.parse(conflict.text).conflicts.some((c) => c.kind === 'UNVERIFIED_SCHEDULE'));
    const badRange = await client.tools
      .call(
        {
          name: 'find_available_rooms',
          args: { ...input, windowEnd: '2026-11-30T09:00:00Z' },
        },
        AbortSignal.timeout(15_000),
      )
      .then(
        () => 'unexpected-success',
        (e) => e.code,
      );
    assert.equal(badRange, 'MCP_TOOL_FAILED', 'MCP must enforce cross-field time validation');

    const member = await request('/auth/login', {
      method: 'POST',
      body: { email: 'student@eventos.local', password: 'eventos123' },
    });
    assert.equal(member.status, 201);
    const memberClient = await connect(member.data.accessToken);
    const invalidClient = await connect('invalid-token');
    const [memberRead, invalidRead] = await Promise.allSettled([
      run(memberClient.tools, 'find_available_rooms', input),
      run(invalidClient.tools, 'list_buildings', {}),
    ]);
    assert.equal(memberRead.status, 'fulfilled');
    assert.deepEqual(memberRead.value.reads[0].result, manual.data);
    assert.equal(invalidRead.status, 'rejected');
    assert.equal(invalidRead.reason.code, 'MCP_TOOL_FAILED', 'No fallback demo identity on bad token');
    assert.equal(modelInputs.length, 7, 'Failed API call must not be followed by an invented model response');
    const emptyInput = { ...input, minCapacity: 999 };
    const empty = await run(client.tools, 'find_available_rooms', emptyInput);
    const emptyManual = await request('/availability/search', { method: 'POST', token, body: emptyInput });
    assert.equal(emptyManual.status, 200);
    assert.deepEqual(empty.reads[0].result, emptyManual.data);
    assert.deepEqual(JSON.parse(empty.text), emptyManual.data);
    assert.deepEqual(emptyManual.data.items, []);
    assert.equal(emptyManual.data.summary.availableRooms, 0);
    assert(
      !JSON.stringify(emptyManual.data).includes('source'),
      'A summary-only empty result has no schedule source to infer.',
    );
    await assert.rejects(client.tools.call({ name: 'create_event', args: {} }, AbortSignal.timeout(1000)), {
      code: 'TOOL_NOT_ALLOWED',
    });
    assert.deepEqual(fixtureErrors, []);
    assert.deepEqual(
      await writeCounts(),
      beforeWrites,
      'Read assistant must not mutate application entities',
    );
    console.log(
      'AI PoC integration OK: controlled provider HTTP, real MCP/API/DB, REST parity, coverage, MEMBER, invalid token isolation, no writes. Live Gemini remains unverified.',
    );
  } finally {
    await Promise.all(clients.map((client) => client.close()));
    await new Promise((done) => fixture.close(done));
    await prisma.room.deleteMany({ where: { buildingId: building.id } });
    await prisma.building.delete({ where: { id: building.id } });
  }
}
