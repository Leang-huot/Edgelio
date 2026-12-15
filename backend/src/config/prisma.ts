import { PrismaClient } from '@prisma/client';

// Single shared Prisma client. Repositories import this; nothing else touches the database.
// The connection string comes from DATABASE_URL (see .env.example); never hardcode credentials.
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

export async function checkDatabaseConnection(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
