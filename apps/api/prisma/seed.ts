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
import { mapStagRoom, type StagRoomInfo } from '../src/modules/stag-sync/stag.mapper';
import { importScheduleFixtures } from '../src/modules/stag-sync/stag.fixtures';

const prisma = new PrismaClient();
const FIXTURES = join(__dirname, '../../../fixtures/stag');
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
  const room = await prisma.room.findFirst({ where: { code: 'J1' } });
  if (!room) return;

  const existing = await prisma.event.findFirst({ where: { title: 'Hackathon FIM 2026' } });
  if (existing) return;

  const startsAt = new Date('2026-11-18T17:00:00.000Z'); // 18:00 Praha, po výuce
  const endsAt = new Date('2026-11-18T20:00:00.000Z');
  const conflicts = await prisma.scheduleOccurrence.count({
    where: { roomId: room.id, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
  });
  if (conflicts) throw new Error('Demo akce koliduje s fixture rozvrhem');
  const event = await prisma.event.create({
    data: {
      title: 'Hackathon FIM 2026',
      description: 'Večerní programovací soutěž pro studenty FIM.',
      organizerId: organizer.id,
      status: 'PUBLISHED',
      expectedAttendees: 80,
      capacityLimit: 100,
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
