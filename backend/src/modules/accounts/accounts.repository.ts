import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

export const accountWithCountInclude = {
  _count: { select: { trades: true } },
} as const;

export type AccountWithCount = Prisma.TradingAccountGetPayload<{
  include: typeof accountWithCountInclude;
}>;

export async function listUserAccounts(userId: string): Promise<AccountWithCount[]> {
  return prisma.tradingAccount.findMany({
    where: { userId },
    include: accountWithCountInclude,
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
}

export async function findUserAccountById(
  userId: string,
  accountId: string,
): Promise<AccountWithCount | null> {
  return prisma.tradingAccount.findFirst({
    where: { id: accountId, userId },
    include: accountWithCountInclude,
  });
}

export async function countUserAccounts(userId: string): Promise<number> {
  return prisma.tradingAccount.count({ where: { userId } });
}

export async function createUserAccount(
  userId: string,
  data: { name: string; broker: string | null; currency: string },
): Promise<AccountWithCount> {
  return prisma.tradingAccount.create({
    data: { ...data, userId },
    include: accountWithCountInclude,
  });
}

export async function updateUserAccount(
  userId: string,
  accountId: string,
  data: Prisma.TradingAccountUncheckedUpdateInput,
): Promise<AccountWithCount | null> {
  const existing = await prisma.tradingAccount.findFirst({
    where: { id: accountId, userId },
    select: { id: true },
  });
  if (!existing) return null;

  return prisma.tradingAccount.update({
    where: { id: accountId },
    data,
    include: accountWithCountInclude,
  });
}

export async function deleteUserAccount(userId: string, accountId: string): Promise<boolean> {
  const result = await prisma.tradingAccount.deleteMany({
    where: { id: accountId, userId },
  });
  return result.count > 0;
}
