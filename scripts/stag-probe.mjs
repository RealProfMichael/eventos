import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const usage =
  'Použití: pnpm stag:probe -- --year 2026 --building J --room J8\nNejprve spusť pnpm build. Rok je počáteční rok akademického roku (2026 pro 2026/27).';

try {
  const args = process.argv.slice(process.argv[2] === '--' ? 3 : 2);
  const { values } = parseArgs({
    args,
    options: {
      year: { type: 'string' },
      building: { type: 'string', default: 'J' },
      room: { type: 'string', default: 'J8' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log(usage);
  } else {
    if (!values.year) throw new Error('Zadej explicitní --year.\n' + usage);
    const { ConfigService } = requireApi('@nestjs/config');
    const { createStagClient } = requireApi(
      fileURLToPath(new URL('../apps/api/dist/modules/stag-sync/stag.config.js', import.meta.url)),
    );
    const { StagScheduleQuerySchema } = requireApi(
      fileURLToPath(new URL('../apps/api/dist/modules/stag-sync/stag.schemas.js', import.meta.url)),
    );
    const query = StagScheduleQuerySchema.parse({
      buildingCode: values.building,
      roomCode: values.room,
      year: values.year,
    });
    const client = createStagClient(new ConfigService());
    const [buildings, rooms] = await Promise.all([client.getBuildings(), client.getRooms(values.building)]);
    if (!rooms.items.some((room) => room.cisloMistnosti === values.room))
      throw new Error('Požadovaná místnost není v odpovědi katalogu STAG.');
    const schedule = await client.getRoomSchedule(query);
    const cached = await client.getBuildings();
    console.log(
      JSON.stringify(
        {
          building: values.building,
          room: values.room,
          academicYear: values.year,
          buildingEntries: buildings.items.length,
          rooms: rooms.items.length,
          scheduleItems: schedule.items.length,
          occupancyKinds: [...new Set(schedule.items.map((item) => item.druhAkce))].sort(),
          fetchedAt: { buildings: buildings.fetchedAt, rooms: rooms.fetchedAt, schedule: schedule.fetchedAt },
          cachePreservesAcquisitionTime: cached.fetchedAt.getTime() === buildings.fetchedAt.getTime(),
          note: 'Jen čtení živého STAG. Databáze a ověřené LIVE pokrytí se tímto příkazem nemění.',
        },
        null,
        2,
      ),
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Ověření STAG selhalo.');
  process.exitCode = 1;
}
