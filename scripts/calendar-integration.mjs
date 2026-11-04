import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

/** B-15: GET /calendar against real HTTP, visibility rules and PostgreSQL overlap filtering. */
export async function verifyCalendar({ prisma, request, token, shared, roomId }) {
  const tag = randomUUID();
  const login = async (email) =>
    (await request('/auth/login', { method: 'POST', body: { email, password: 'eventos123' } })).data
      .accessToken;
  const [organizer, manager, student] = await Promise.all(
    ['organizator', 'spravce', 'student'].map((name) =>
      prisma.user.findUniqueOrThrow({ where: { email: `${name}@eventos.local` } }),
    ),
  );
  const managerToken = await login(manager.email);
  const studentToken = await login(student.email);
  const room = await prisma.room.findUniqueOrThrow({ where: { id: roomId } });
  const otherRoom = await prisma.room.findFirstOrThrow({ where: { buildingId: { not: room.buildingId } } });
  const day = (h) => new Date(`2027-03-01T${String(h).padStart(2, '0')}:00:00.000Z`);
  const eventIds = [];
  const add = async (organizerId, status, visibility, reservation) => {
    const event = await prisma.event.create({
      data: { title: `Calendar ${tag}`, organizerId, status, visibility, expectedAttendees: 10 },
    });
    eventIds.push(event.id);
    await prisma.reservation.create({
      data: { eventId: event.id, requestedById: organizerId, ...reservation },
    });
    return event.id;
  };
  const query = (params, t = token) => {
    const search = new URLSearchParams({ from: day(0).toISOString(), to: day(23).toISOString(), ...params });
    return request(`/calendar?${search}`, { token: t });
  };
  const ids = async (params, t = token) => {
    const res = await query(params, t);
    assert.equal(res.status, 200, JSON.stringify(res.data));
    res.data.forEach((item) => shared.CalendarItemSchema.parse(item));
    return res.data.map((item) => item.eventId);
  };
  try {
    const published = await add(organizer.id, 'PUBLISHED', 'PUBLIC', {
      roomId,
      startsAt: day(10),
      endsAt: day(11),
      status: 'CONFIRMED',
    });
    const draft = await add(organizer.id, 'DRAFT', 'PUBLIC', {
      roomId: otherRoom.id,
      startsAt: day(12),
      endsAt: day(13),
      status: 'PENDING',
    });
    const internal = await add(manager.id, 'PUBLISHED', 'INTERNAL', {
      roomId,
      startsAt: day(14),
      endsAt: day(15),
      status: 'CONFIRMED',
    });
    const cancelled = await add(organizer.id, 'PUBLISHED', 'PUBLIC', {
      roomId,
      startsAt: day(16),
      endsAt: day(17),
      status: 'CANCELLED',
    });
    const cancelledEvent = await add(organizer.id, 'CANCELLED', 'PUBLIC', {
      roomId: otherRoom.id,
      startsAt: day(18),
      endsAt: day(19),
      status: 'CANCELLED',
    });
    assert.deepEqual(
      await ids({}),
      [published, draft, cancelledEvent],
      'owner sees own draft and cancelled event, not INTERNAL of others, not a lone cancelled reservation',
    );
    assert.deepEqual(
      await ids({}, managerToken),
      [published, internal],
      'manager sees internal, not foreign draft',
    );
    assert.deepEqual(await ids({}, studentToken), [published], 'member sees only public published events');
    assert.deepEqual(await ids({ mine: 'true' }), [published, draft, cancelledEvent]);
    assert.deepEqual(await ids({ mine: 'true' }, studentToken), []);
    assert.deepEqual(await ids({ roomId: otherRoom.id }), [draft, cancelledEvent]);
    assert.deepEqual(await ids({ buildingId: otherRoom.buildingId }), [draft, cancelledEvent]);
    // UC3 6b: a cancelled event stays readable for admin and former participants, not for everybody else.
    const adminToken = await login('admin@eventos.local');
    assert.deepEqual(await ids({}, adminToken), [published, draft, internal, cancelledEvent]);
    await prisma.registration.create({ data: { eventId: cancelledEvent, userId: student.id } });
    assert.deepEqual(
      await ids({}, studentToken),
      [published, cancelledEvent],
      'participant keeps the cancelled event',
    );
    const cancelledItem = (
      await query({ roomId: otherRoom.id, from: day(18).toISOString(), to: day(19).toISOString() })
    ).data;
    assert.equal(cancelledItem[0].status, 'CANCELLED');
    assert(!(await ids({})).includes(cancelled));
    const [item] = (await query({ roomId, from: day(10).toISOString(), to: day(11).toISOString() })).data;
    assert.equal(item.roomCode, room.code);
    assert.equal(item.startsAt, day(10).toISOString());
    assert.equal(item.status, 'CONFIRMED');
    assert.deepEqual(
      await ids({ from: day(11).toISOString(), to: day(12).toISOString() }),
      [],
      'half-open: touching ends are not overlap',
    );
    assert.deepEqual(await ids({ from: day(9).toISOString(), to: day(10).toISOString() }), []);
    assert.equal((await query({ from: day(5).toISOString(), to: day(5).toISOString() })).status, 400);
    assert.equal((await request('/calendar?from=2027-03-01T00:00:00Z&to=2027-03-02T00:00:00Z')).status, 401);
  } finally {
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  }
}
