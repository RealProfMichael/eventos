import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const usage =
  'Použití: pnpm stag:catalog -- --buildings J,A [--apply]\nBez --apply jde jen o náhled bez databáze. Nejprve spusť pnpm build.';
let prisma;
try {
  const { values } = parseArgs({
    args: process.argv.slice(process.argv[2] === '--' ? 3 : 2),
    options: {
      buildings: { type: 'string' },
      apply: { type: 'boolean', default: false },
      help: { type: 'boolean' },
    },
  });
  if (values.help) console.log(usage);
  else {
    if (!values.buildings) throw new Error('Zadej explicitně --buildings.\n' + usage);
    if (values.apply && !process.env.DATABASE_URL) throw new Error('Pro --apply nastav DATABASE_URL.');
    const { ConfigService } = requireApi('@nestjs/config');
    const module = (name) =>
      requireApi(fileURLToPath(new URL(`../apps/api/dist/modules/stag-sync/${name}.js`, import.meta.url)));
    const { createStagClient } = module('stag.config');
    const { readStagCatalog, CatalogBuildingCodesSchema } = module('stag.catalog-plan');
    const codes = CatalogBuildingCodesSchema.parse(values.buildings.split(','));
    const client = createStagClient(new ConfigService());
    if (values.apply) {
      const { PrismaClient } = requireApi('@prisma/client');
      const { StagCatalogImporter } = module('stag.catalog');
      prisma = new PrismaClient();
      console.log(
        JSON.stringify(
          {
            mode: 'APPLIED',
            ...(await new StagCatalogImporter(prisma, client).sync(codes)),
            note: 'Katalog uložen. Ověřené LIVE pokrytí rozvrhů tím nevzniká.',
          },
          null,
          2,
        ),
      );
    } else {
      const plan = await readStagCatalog(client, codes);
      console.log(
        JSON.stringify(
          {
            mode: 'PREVIEW',
            buildings: plan.buildings.map((building) => ({
              code: building.code,
              name: building.name,
              fetchedAt: building.fetchedAt,
              rooms: building.rooms.length,
              potentiallyEligible: building.rooms.filter((room) => room.isActive).length,
              excludedByPolicy: building.rooms.filter((room) => !room.isActive).length,
            })),
            note: 'Bez zápisu do DB. Kontrola aliasů proti existujícímu katalogu proběhne teprve při --apply.',
          },
          null,
          2,
        ),
      );
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Import katalogu selhal.');
  process.exitCode = 1;
} finally {
  await prisma?.$disconnect();
}
