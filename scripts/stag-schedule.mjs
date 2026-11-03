import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const usage =
  'Použití: pnpm stag:schedule -- --building J --room J8 --from 2026-10-20 --to 2026-10-27 [--apply]\nDatumy jsou pražské půlnoci, --to je výlučné. Náhled nezapisuje do DB. Nejprve pnpm build.';
let prisma;
try {
  const { values } = parseArgs({
    args: process.argv.slice(process.argv[2] === '--' ? 3 : 2),
    options: {
      building: { type: 'string' },
      room: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      apply: { type: 'boolean', default: false },
      help: { type: 'boolean' },
    },
  });
  if (values.help) console.log(usage);
  else {
    if (!values.building || !values.room || !values.from || !values.to) throw new Error(usage);
    const { parsePragueInput } = requireApi('@eventos/shared');
    const midnight = (value) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Datum musí mít tvar YYYY-MM-DD.');
      return new Date(parsePragueInput(`${value}T00:00`));
    };
    const location = { buildingCode: values.building.trim(), roomCode: values.room.trim() };
    const window = { from: midnight(values.from), to: midnight(values.to) };
    const load = (name) =>
      requireApi(fileURLToPath(new URL(`../apps/api/dist/modules/stag-sync/${name}.js`, import.meta.url)));
    const { ConfigService } = requireApi('@nestjs/config');
    const client = load('stag.config').createStagClient(new ConfigService());
    load('stag.schedule-window').ScheduleWindowSchema.parse(window);
    if (values.apply) {
      if (!process.env.DATABASE_URL) throw new Error('Pro --apply nastav DATABASE_URL.');
      const { PrismaClient } = requireApi('@prisma/client');
      prisma = new PrismaClient();
      const room = await prisma.room.findFirstOrThrow({
        where: { code: location.roomCode, building: { code: location.buildingCode } },
      });
      const result = await new (load('stag.schedule-import').StagScheduleImporter)(prisma, client).sync({
        roomId: room.id,
        ...window,
      });
      console.log(JSON.stringify({ mode: 'APPLIED', ...result }, null, 2));
    } else {
      const snapshot = await client.getRoomScheduleWindow({ ...location, ...window });
      const plan = load('stag.schedule-plan').planRoomSchedule(
        snapshot.items,
        location,
        window.from,
        window.to,
      );
      console.log(
        JSON.stringify(
          {
            mode: 'PREVIEW',
            ...location,
            ...window,
            fetchedAt: snapshot.fetchedAt,
            slots: plan.length,
            occurrences: plan.reduce((sum, item) => sum + item.occurrences.length, 0),
            academicYears: [...new Set(snapshot.items.map((item) => item.rok))].sort(),
            occupancyKinds: [...new Set(snapshot.items.map((item) => item.druhAkce))].sort(),
            note: 'Bez zápisu do DB. LIVE vznikne až po úspěšném --apply nad čerstvým jednoznačným STAG katalogem.',
          },
          null,
          2,
        ),
      );
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Import rozvrhu selhal.');
  process.exitCode = 1;
} finally {
  await prisma?.$disconnect();
}
