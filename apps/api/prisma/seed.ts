/**
 * Seed databáze: demo uživatelé pro každou roli, budovy a místnosti z uložených STAG dat
 * (fixtures/stag), ukázková akce s rezervací a přihláškou.
 *
 * Spuštění: `pnpm db:seed` (nebo `pnpm db:reset` = smaže DB, migruje a seeduje).
 * Rozvrhy osmi místností jsou importovány z fixtures. Ostatní místnosti zůstávají neověřené.
 */
import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { mapStagRoom, type StagRoomInfo } from '../src/modules/stag-sync/stag.mapper';
import { importScheduleFixtures } from '../src/modules/stag-sync/stag.fixtures';
import { checkRoomConflicts } from '../src/modules/availability/availability.engine';

const prisma = new PrismaClient();
const FIXTURES = join(__dirname, '../../../fixtures/stag');
type DemoSlot = { roomCode: string; startsAt: string; endsAt: string };
const demo = readJson<
  DemoSlot & {
    title: string;
    buildingCode: string;
    expectedAttendees: number;
    capacityLimit: number;
    alternatives: DemoSlot[];
  }
>(join(FIXTURES, '../demo/scenario.json'));
export const DEMO_PASSWORD = 'eventos123';

const demoUsers: { email: string; name: string; role: Role }[] = [
  { email: 'admin@eventos.local', name: 'Adéla Adminová', role: 'ADMIN' },
  { email: 'spravce@eventos.local', name: 'Stanislav Správce', role: 'SPACE_MANAGER' },
  { email: 'organizator@eventos.local', name: 'Olga Organizátorová', role: 'ORGANIZER' },
  { email: 'student@eventos.local', name: 'Standa Student', role: 'MEMBER' },
  { email: 'student2@eventos.local', name: 'Simona Studentová', role: 'MEMBER' },
];

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

async function seedUsers() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const u of demoUsers) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role },
      create: { ...u, passwordHash },
    });
  }
  console.log(`✔ uživatelé: ${demoUsers.length} (heslo: ${DEMO_PASSWORD})`);
}

async function seedCatalog() {
  const files = readdirSync(join(FIXTURES, 'rooms')).filter((f) => f.endsWith('.json'));
  let roomCount = 0;
  for (const file of files) {
    const { mistnostInfo } = readJson<{ mistnostInfo: StagRoomInfo[] }>(join(FIXTURES, 'rooms', file));
    if (!mistnostInfo?.length) continue;
    const first = mistnostInfo[0];
    const building = await prisma.building.upsert({
      where: { code: first.zkrBudovy },
      update: {},
      create: {
        code: first.zkrBudovy,
        name: `Budova ${first.zkrBudovy}`,
        address: first.adresaBudovy,
        lat: first.budovaGPSX,
        lng: first.budovaGPSY,
      },
    });
    for (const raw of mistnostInfo) {
      const room = mapStagRoom(raw);
      await prisma.room.upsert({
        where: { buildingId_code: { buildingId: building.id, code: room.code } },
        update: { ...room, lastSyncedAt: new Date() },
        create: { ...room, buildingId: building.id, lastSyncedAt: new Date() },
      });
      roomCount++;
    }
  }
  console.log(`✔ budovy: ${files.length}, místnosti: ${roomCount}`);
}

async function seedDemoEvent() {
  const organizer = await prisma.user.findUniqueOrThrow({ where: { email: 'organizator@eventos.local' } });
  const student = await prisma.user.findUniqueOrThrow({ where: { email: 'student@eventos.local' } });
  const room = await prisma.room.findFirstOrThrow({
    where: { code: demo.roomCode, building: { code: demo.buildingCode } },
  });

  const existing = await prisma.event.findFirst({
    where: { title: demo.title },
    include: { reservations: true },
  });
  if (existing) {
    assert.equal(existing.organizerId, organizer.id, 'Demo akci vlastní jiný organizátor');
    assert.equal(existing.expectedAttendees, demo.expectedAttendees);
    assert.equal(existing.capacityLimit, demo.capacityLimit);
    assert.equal(existing.status, 'PUBLISHED');
    assert.equal(existing.registrationOpen, true);
    assert.equal(existing.reservations.length, 1, 'Demo akce musí mít jednu rezervaci');
    const reservation = existing.reservations[0];
    assert.equal(reservation.roomId, room.id);
    assert.equal(reservation.status, 'CONFIRMED');
    assert.equal(reservation.startsAt.toISOString(), demo.startsAt);
    assert.equal(reservation.endsAt.toISOString(), demo.endsAt);
  }

  // Use the real availability engine: coverage, capacity, teaching, reservations and blocks.
  await prisma.$transaction(async (tx) => {
    for (const candidate of [demo, ...demo.alternatives]) {
      const candidateRoom = await tx.room.findFirstOrThrow({
        where: { code: candidate.roomCode, building: { code: demo.buildingCode } },
      });
      const result = await checkRoomConflicts(
        tx,
        {
          roomId: candidateRoom.id,
          startsAt: candidate.startsAt,
          endsAt: candidate.endsAt,
          expectedAttendees: demo.expectedAttendees,
          ignoreReservationId: existing?.reservations[0].id,
        },
        organizer,
      );
      assert(result.ok, `Demo termín ${candidate.startsAt}: ${JSON.stringify(result.conflicts)}`);
    }
  });
  console.log('✔ demo termín a dvě alternativy: ověřené pokrytí, kapacita a bez konfliktů');
  if (existing) return;
  const startsAt = new Date(demo.startsAt);
  const endsAt = new Date(demo.endsAt);
  const event = await prisma.event.create({
    data: {
      title: demo.title,
      description: 'Večerní programovací soutěž pro studenty FIM.',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      expectedAttendees: demo.expectedAttendees,
      capacityLimit: demo.capacityLimit,
      registrationOpen: true,
      reservations: {
        create: { roomId: room.id, startsAt, endsAt, status: 'CONFIRMED', requestedById: organizer.id },
      },
      registrations: { create: { userId: student.id } },
    },
  });
  await prisma.auditLog.create({
    data: {
      actorId: organizer.id,
      actorType: 'USER',
      entityType: 'Event',
      entityId: event.id,
      action: 'created',
      changes: { title: event.title },
    },
  });
  console.log('✔ ukázková akce: Hackathon FIM 2026');
}

async function main() {
  await seedUsers();
  await seedCatalog();
  console.log(`✔ rozvrhové výskyty: ${await importScheduleFixtures(prisma, join(FIXTURES, 'schedules'))}`);
  await seedDemoEvent();
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
