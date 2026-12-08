import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createNotificationSmtp } from './notification-smtp-fixture.mjs';

export async function verifyNotifications({ prisma, request, shared, requireApi }) {
  const tag = randomUUID(),
    secret = `PRIVATE_RESERVATION_NOTE_${tag}`;
  const actors = {};
  for (const name of ['admin', 'organizator', 'spravce', 'student']) {
    const session = await request('/auth/login', {
      method: 'POST',
      body: { email: `${name}@eventos.local`, password: 'eventos123' },
    });
    assert.equal(session.status, 201);
    actors[name] = { ...session.data.user, token: session.data.accessToken };
  }
  const owner = actors.organizator,
    member = actors.student,
    manager = actors.spravce,
    admin = actors.admin;
  const event = await prisma.event.create({
    data: { title: `Notification ${tag}`, organizerId: owner.id, expectedAttendees: 10 },
  });
  const link = `/events/${event.id}`;
  let room, guard, worker, worker2, smtp;
  const oldEnv = Object.fromEntries(
    ['SMTP_HOST', 'SMTP_PORT', 'NOTIFICATIONS_EMAIL_ENABLED'].map((key) => [key, process.env[key]]),
  );
  const notify = (message, key, actor = owner) =>
    request(`/events/${event.id}/notify`, {
      method: 'POST',
      token: actor.token,
      body: { message },
      headers: key === undefined ? {} : { 'Idempotency-Key': key },
    });
  const whereMessage = { message: { link } };
  const rows = () => prisma.notification.findMany({ where: whereMessage, include: { message: true } });
  try {
    await prisma.registration.createMany({
      data: [
        { eventId: event.id, userId: member.id, status: 'REGISTERED' },
        { eventId: event.id, userId: manager.id, status: 'WAITLISTED' },
        { eventId: event.id, userId: admin.id, status: 'CANCELLED' },
      ],
    });
    assert.equal((await request('/notifications')).status, 401);
    assert.equal((await request('/notifications/read-all', { method: 'POST' })).status, 401);
    assert.equal((await notify('Denied', tag, member)).status, 403);
    assert.equal((await notify('Denied', tag, manager)).status, 404);
    assert.equal((await notify('', tag)).status, 400);
    assert.equal((await notify('Invalid key', 'bad key')).status, 400);
    const results = await Promise.all([notify(`Message ${tag}`, tag), notify(`Message ${tag}`, tag)]);
    for (const res of results) {
      assert.equal(res.status, 201, `Concurrent notify returned ${JSON.stringify(res.data)}`);
      assert.deepEqual(shared.NotifyAttendeesResponseSchema.parse(res.data), { recipientCount: 2 });
    }
    assert.equal((await rows()).length, 2, 'Concurrent replay cannot duplicate in-app messages');
    assert.equal(new Set((await rows()).map((row) => row.messageId)).size, 1, 'Recipients share one message');
    assert.equal(await prisma.notificationMessage.count({ where: { link } }), 1);
    assert.equal((await notify('Different body', tag)).status, 409);
    const memberRow = (await rows()).find((row) => row.userId === member.id);
    const list = await request('/notifications', { token: member.token });
    assert.equal(list.status, 200);
    list.data.forEach((row) => {
      shared.NotificationSchema.parse(row);
      assert.deepEqual(Object.keys(row).sort(), [
        'body',
        'createdAt',
        'id',
        'link',
        'readAt',
        'title',
        'type',
      ]);
    });
    assert(list.data.some((row) => row.id === memberRow.id));
    for (const actor of [owner, admin, manager]) {
      assert.equal(
        (await request(`/notifications/${memberRow.id}/read`, { method: 'POST', token: actor.token })).status,
        404,
      );
    }
    const read = await request(`/notifications/${memberRow.id}/read`, {
      method: 'POST',
      token: member.token,
    });
    assert.equal(read.status, 201);
    assert(read.data.readAt);
    assert.equal((await rows()).find((row) => row.userId === manager.id).readAt, null);
    assert.equal(
      (await request(`/notifications/${memberRow.id}/read`, { method: 'POST', token: member.token })).data
        .readAt,
      read.data.readAt,
    );
    const all = await request('/notifications/read-all', { method: 'POST', token: manager.token });
    assert.equal(all.status, 201);
    assert(shared.NotificationsReadAllResponseSchema.parse(all.data).updatedCount >= 1);
    assert.equal(
      (await request('/notifications/read-all', { method: 'POST', token: manager.token })).data.updatedCount,
      0,
    );

    const building = await prisma.building.findFirstOrThrow();
    const startsAt = new Date(Date.now() + 10 * 86_400_000),
      endsAt = new Date(startsAt.getTime() + 3_600_000);
    room = await prisma.room.create({
      data: {
        buildingId: building.id,
        code: `notification-${tag}`,
        capacity: 40,
        type: 'Notification test',
        source: 'LOCAL',
        scheduleSource: 'FIXTURE',
        scheduleSyncedAt: new Date(),
        scheduleCoveredFrom: new Date(startsAt.getTime() - 86_400_000),
        scheduleCoveredTo: new Date(endsAt.getTime() + 86_400_000),
      },
    });
    const reservation = await request('/reservations', {
      method: 'POST',
      token: owner.token,
      body: {
        eventId: event.id,
        roomId: room.id,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        note: secret,
      },
    });
    assert.equal(reservation.status, 201, JSON.stringify(reservation.data));
    const notices = (await rows()).filter((row) => row.message.type === 'reservation.created');
    assert.equal(notices.length, 3);
    assert(!JSON.stringify(await rows()).includes(secret));
    // Same durable source ID is idempotent even if queued twice or the bus replays it.
    const { persistDomainNotifications } = requireApi('./dist/modules/notifications/notification-writer.js');
    const source = await prisma.auditLog.findFirstOrThrow({
      where: { entityType: 'Reservation', entityId: reservation.data.id, action: 'created' },
    });
    const message = {
      id: source.id,
      name: 'reservation.created',
      occurredAt: source.createdAt.toISOString(),
      payload: {
        actor: { userId: owner.id, type: 'USER', correlationId: tag },
        eventId: event.id,
        reservationId: reservation.data.id,
        roomId: room.id,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        changes: { reservation: { before: null, after: { note: secret } } },
      },
    };
    await prisma.$transaction((tx) => persistDomainNotifications(tx, message));
    assert.equal((await rows()).filter((r) => r.message.type === 'reservation.created').length, 3);

    // Reject real INSERTs: explicit notify and source changes must return errors with no partial write.
    guard = `notification_${tag.replaceAll('-', '')}`;
    await prisma.$executeRawUnsafe(
      `CREATE FUNCTION ${guard}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS (SELECT 1 FROM "NotificationMessage" WHERE "id" = NEW."messageId" AND "link" = TG_ARGV[0]) THEN RAISE EXCEPTION 'notification storage failure'; END IF; RETURN NEW; END; $$`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TRIGGER ${guard} BEFORE INSERT ON "Notification" FOR EACH ROW EXECUTE FUNCTION ${guard}('${link}')`,
    );
    const before = await prisma.event.findUniqueOrThrow({ where: { id: event.id } });
    const count = (await rows()).length;
    const messageCount = await prisma.notificationMessage.count({ where: { link } });
    assert.equal((await notify('Must fail', 'failed-key')).status, 500);
    assert.equal(
      (
        await request(`/events/${event.id}`, {
          method: 'PATCH',
          token: owner.token,
          body: { title: 'Must roll back' },
        })
      ).status,
      500,
    );
    assert.deepEqual(await prisma.event.findUniqueOrThrow({ where: { id: event.id } }), before);
    assert.equal((await rows()).length, count);
    assert.equal(await prisma.notificationMessage.count({ where: { link } }), messageCount);
    assert.equal(
      await prisma.notificationRequest.count({
        where: { sourceKey: `notify:${owner.id}:${event.id}:failed-key` },
      }),
      0,
    );
    await prisma.$executeRawUnsafe(`DROP TRIGGER ${guard} ON "Notification"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION ${guard}()`);
    guard = undefined;
    assert.equal((await notify('Retry after storage recovery', 'failed-key')).status, 201);

    smtp = await createNotificationSmtp();
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = String(smtp.port);
    process.env.NOTIFICATIONS_EMAIL_ENABLED = 'true';
    const { NotificationEmailWorker } = requireApi(
      './dist/modules/notifications/notification-email.worker.js',
    );
    // Scope only candidate selection to isolated fixture rows; claims and all writes hit real PostgreSQL.
    const scoped = {
      notification: {
        findMany: (args) =>
          prisma.notification.findMany({ ...args, where: { AND: [args.where, whereMessage] } }),
        updateMany: (args) => prisma.notification.updateMany(args),
      },
      user: prisma.user,
    };
    worker = new NotificationEmailWorker(scoped);
    worker2 = new NotificationEmailWorker(scoped);
    smtp.fail = true;
    await worker.drain();
    assert(
      (await rows()).every(
        (row) => row.emailSentAt === null && row.emailAttempts === 1 && row.lastEmailError,
      ),
    );
    assert.equal(smtp.messages.length, 0);
    assert.equal(
      (await request('/notifications', { token: member.token })).status,
      200,
      'In-app messages survive SMTP failure',
    );
    await prisma.notification.updateMany({
      where: whereMessage,
      data: {
        nextEmailAttemptAt: new Date(0),
        emailClaimUntil: new Date(0),
        emailClaimToken: 'expired-worker',
      },
    });
    smtp.fail = false;
    await Promise.all([worker.drain(), worker2.drain()]);
    const delivered = await rows();
    assert(
      delivered.every((row) => row.emailSentAt && row.emailAttempts === 2 && row.emailClaimToken === null),
    );
    assert.equal(smtp.messages.length, delivered.length, 'Concurrent workers claim each message once');
    for (const mail of smtp.messages) {
      const unfolded = mail.raw.replace(/=\r\n/g, '');
      assert(!unfolded.includes(secret), 'Private reservation note must not enter SMTP DATA');
      assert(!unfolded.includes('changes.reservation'));
    }
    await worker.drain();
    assert.equal(smtp.messages.length, delivered.length, 'Sent messages are not redelivered');
    assert.equal(
      new Set(smtp.messages.map((m) => /Message-ID: (.+)/i.exec(m.raw)?.[1])).size,
      delivered.length,
    );
    console.log(
      'Notifications B-23 OK: own-only read/read-all, idempotent explicit notify, atomic storage failure, private note allowlist, SMTP failure/retry and concurrent delivery.',
    );
  } finally {
    await worker?.onModuleDestroy();
    await worker2?.onModuleDestroy();
    await smtp?.close();
    for (const [key, value] of Object.entries(oldEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (guard) {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${guard} ON "Notification"`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${guard}()`);
    }
    const reservations = await prisma.reservation.findMany({ where: { eventId: event.id } });
    await prisma.notification.deleteMany({ where: whereMessage });
    await prisma.notificationMessage.deleteMany({ where: { link } });
    await prisma.notificationRequest.deleteMany({ where: { eventId: event.id } });
    await prisma.auditLog.deleteMany({
      where: { entityId: { in: [event.id, ...reservations.map((r) => r.id)] } },
    });
    await prisma.event.delete({ where: { id: event.id } });
    if (room) await prisma.room.delete({ where: { id: room.id } });
  }
}
