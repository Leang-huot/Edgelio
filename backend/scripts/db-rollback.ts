import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Rolls back the most recently applied migration using its reviewed .down.sql file,
 * inside a single transaction, and un-records it from _prisma_migrations.
 * Guarded: only runs against databases whose name ends in _dev or _test.
 */
export async function rollbackLatest(prisma: PrismaClient): Promise<string | null> {
  const [{ current_database: db }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (!/_(dev|test)$/.test(db!)) throw new Error(`Refusing to roll back database "${db}" (name must end in _dev or _test).`);

  const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
    SELECT migration_name FROM "_prisma_migrations"
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
    ORDER BY started_at DESC LIMIT 1`;
  const name = rows[0]?.migration_name;
  if (!name) return null;

  const sql = readFileSync(join(root, 'prisma', 'rollbacks', `${name}.down.sql`), 'utf8');
  const statements = sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  await prisma.$transaction(async (tx) => {
    for (const s of statements) await tx.$executeRawUnsafe(s);
    await tx.$executeRaw`DELETE FROM "_prisma_migrations" WHERE migration_name = ${name}`;
  });
  return name;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await import('dotenv/config');
  const prisma = new PrismaClient();
  try {
    const name = await rollbackLatest(prisma);
    console.log(name ? `Rolled back ${name}` : 'No applied migration to roll back.');
  } finally {
    await prisma.$disconnect();
  }
}
