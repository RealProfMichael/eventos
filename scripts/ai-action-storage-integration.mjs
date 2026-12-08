import assert from 'node:assert/strict';

/** Ordinary HTTP/MCP requests and the real periodic worker; no test-only cleanup endpoint. */
export async function verifyAiActionStorage({ prisma, request, shared, actor, client, eventId, executed }) {
  const operation = { kind: 'REGISTER_FOR_EVENT', eventId };
  const propose = () => request('/ai/actions', { method: 'POST', token: actor.token, body: { operation } });
  const domainBefore = await Promise.all([
    prisma.event.count(),
    prisma.reservation.count(),
    prisma.registration.count(),
    prisma.auditLog.count(),
  ]);
  const first = await client.callTool({ name: 'register_for_event', arguments: { eventId } });
  assert(!first.isError);
  const firstAction = shared.AiActionSchema.parse(JSON.parse(first.content[0].text));
  for (let i = 1; i < 29; i++) assert.equal((await propose()).status, 201);
  const race = await Promise.all([propose(), propose()]);
  assert.deepEqual(race.map((response) => response.status).sort(), [201, 429]);
  assert.equal(await prisma.aiAction.count({ where: { userId: actor.id } }), 30);
  assert.equal((await propose()).status, 429);
  assert(
    (await client.callTool({ name: 'register_for_event', arguments: { eventId } })).isError,
    'MCP and REST must share the same persisted quota.',
  );
  assert.equal(
    (await request(`/ai/actions/${firstAction.id}/cancel`, { method: 'POST', token: actor.token })).status,
    200,
  );
  assert.equal((await propose()).status, 429, 'Cancelling a proposal must not reset the creation quota.');
  assert.deepEqual(
    await Promise.all([
      prisma.event.count(),
      prisma.reservation.count(),
      prisma.registration.count(),
      prisma.auditLog.count(),
    ]),
    domainBefore,
  );
  // Advance only this fixture's stored timestamps beyond the rolling window, without a minute-long sleep.
  await prisma.aiAction.updateMany({
    where: { userId: actor.id },
    data: { createdAt: new Date(Date.now() - 61_000) },
  });
  assert.equal((await propose()).status, 201, 'Quota capacity must return after the rolling window.');

  const old = new Date(Date.now() - 26 * 3_600_000);
  const expired = new Date(Date.now() - 25 * 3_600_000);
  const disposable = [];
  for (const status of ['PROPOSED', 'CANCELLED', 'EXPIRED', 'FAILED']) {
    const row = await prisma.aiAction.create({
      data: { userId: actor.id, operation, status, createdAt: old, expiresAt: expired },
    });
    disposable.push(row.id);
  }
  const recent = await prisma.aiAction.create({
    data: {
      userId: actor.id,
      operation,
      status: 'EXPIRED',
      createdAt: new Date(Date.now() - 2 * 3_600_000),
      expiresAt: new Date(Date.now() - 3_600_000),
    },
  });
  const withResult = await prisma.aiAction.create({
    data: {
      userId: actor.id,
      operation,
      status: 'FAILED',
      createdAt: old,
      expiresAt: expired,
      result: { evidence: 'retain' },
    },
  });
  const executedBefore = await prisma.aiAction.update({
    where: { id: executed.id },
    data: { createdAt: old, expiresAt: expired },
  });
  const auditBefore = await prisma.auditLog.findMany({
    where: { entityId: executed.result.eventId },
    orderBy: { id: 'asc' },
  });
  assert.equal(auditBefore.length, 1);
  const deadline = Date.now() + 75_000;
  while (await prisma.aiAction.count({ where: { id: { in: disposable } } })) {
    assert(Date.now() < deadline, 'The scheduled retention worker must remove old unexecuted proposals.');
    await new Promise((done) => setTimeout(done, 250));
  }
  assert.deepEqual(await prisma.aiAction.findUniqueOrThrow({ where: { id: executed.id } }), executedBefore);
  assert.deepEqual(
    await prisma.auditLog.findMany({ where: { entityId: executed.result.eventId }, orderBy: { id: 'asc' } }),
    auditBefore,
  );
  assert(await prisma.aiAction.findUnique({ where: { id: recent.id } }));
  assert(await prisma.aiAction.findUnique({ where: { id: withResult.id } }));
  assert(await prisma.aiAction.findUnique({ where: { id: firstAction.id } }));
  console.log(
    'AI storage OK: shared REST/MCP quota, concurrent last slot, cancel cannot bypass, window recovery, scheduled retention and preserved execution/audit.',
  );
}
