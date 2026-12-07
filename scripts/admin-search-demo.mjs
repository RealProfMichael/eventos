import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const target = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://invalid/invalid');
assert(
  ['postgres:', 'postgresql:'].includes(target.protocol) &&
    ['localhost', '127.0.0.1'].includes(target.hostname) &&
    /^\/[^/]+_test$/.test(target.pathname),
  'Nastav TEST_DATABASE_URL na vlastní místní databázi končící _test.',
);

const requireApi = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { PrismaClient } = requireApi('@prisma/client');
const bcrypt = requireApi('bcryptjs');
const prisma = new PrismaClient({ datasourceUrl: target.href });
try {
  const disabledAt = new Date();
  const firstNames = ['Ema', 'Jakub', 'Anna', 'Matěj', 'Klára', 'David'];
  const passwordHash = await bcrypt.hash(randomUUID(), 12);
  const result = await prisma.user.createMany({
    data: Array.from({ length: 300 }, (_, index) => {
      const code = String(index + 1).padStart(3, '0');
      return {
        email: `ukazka-${code}@eventos.example`,
        name: `${firstNames[index % firstNames.length]} Ukázkový účet ${code}`,
        passwordHash,
        disabledAt,
      };
    }),
    skipDuplicates: true,
  });
  console.log(`Přidáno ${result.count} fiktivních účtů. Vyhledejte například „ukazka-127“.`);
} finally {
  await prisma.$disconnect();
}
