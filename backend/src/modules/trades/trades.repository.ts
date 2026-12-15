import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import type { ListTradesQuery, TradeSort } from './trades.schemas.js';

const accountSelect = { id: true, name: true, currency: true } as const;
const imageSelect = {
  id: true,
  storageKey: true,
  originalFilename: true,
  mimeType: true,
  fileSize: true,
  createdAt: true,
} as const;

export const tradeWithAccountInclude = {
  account: { select: accountSelect },
} as const;

export const tradeDetailInclude = {
  account: { select: accountSelect },
  images: { select: imageSelect, orderBy: { createdAt: 'asc' as const } },
} as const;

export type TradeWithAccount = Prisma.TradeGetPayload<{ include: typeof tradeWithAccountInclude }>;
export type TradeWithDetail = Prisma.TradeGetPayload<{ include: typeof tradeDetailInclude }>;

function buildOrderBy(sort: TradeSort): Prisma.TradeOrderByWithRelationInput[] {
  const [field, dir] = sort.split(':') as [string, 'asc' | 'desc'];
  switch (field) {
    case 'entryTime':
      return [{ entryTime: dir }, { id: 'desc' }];
    case 'pnl':
      return [{ pnl: { sort: dir, nulls: 'last' } }, { entryTime: 'desc' }];
    case 'createdAt':
      return [{ createdAt: dir }, { id: 'desc' }];
    case 'instrument':
      return [{ instrument: dir }, { entryTime: 'desc' }];
    default:
      return [{ entryTime: 'desc' }, { id: 'desc' }];
  }
}

export async function findAccountForUser(userId: string, accountId?: string) {
  if (accountId) {
    return prisma.tradingAccount.findFirst({ where: { id: accountId, userId } });
  }
  return prisma.tradingAccount.findFirst({
    where: { userId },
    orderBy: { createdAt: 'asc' },
  });
}

export async function listUserTrades(userId: string, query: ListTradesQuery) {
  const where: Prisma.TradeWhereInput = { userId };

  if (query.from || query.to) {
    where.entryTime = {
      ...(query.from ? { gte: query.from } : {}),
      ...(query.to ? { lt: query.to } : {}),
    };
  }
  if (query.outcome) where.outcome = query.outcome;
  if (query.instrument) where.instrument = { equals: query.instrument, mode: 'insensitive' };
  if (query.accountId) where.accountId = query.accountId;

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await prisma.$transaction([
    prisma.trade.findMany({
      where,
      include: tradeWithAccountInclude,
      orderBy: buildOrderBy(query.sort),
      skip,
      take: query.limit,
    }),
    prisma.trade.count({ where }),
  ]);

  return { items, total };
}

export async function findUserTradeById(userId: string, tradeId: string): Promise<TradeWithDetail | null> {
  return prisma.trade.findFirst({
    where: { id: tradeId, userId },
    include: tradeDetailInclude,
  });
}

export async function createUserTrade(
  userId: string,
  data: Omit<Prisma.TradeUncheckedCreateInput, 'userId'>,
): Promise<TradeWithAccount> {
  return prisma.trade.create({
    data: { ...data, userId },
    include: tradeWithAccountInclude,
  });
}

export async function updateUserTrade(
  userId: string,
  tradeId: string,
  data: Prisma.TradeUncheckedUpdateInput,
): Promise<TradeWithDetail | null> {
  // Verify ownership before updating; Prisma update requires unique key so we guard with findFirst.
  const existing = await prisma.trade.findFirst({ where: { id: tradeId, userId }, select: { id: true } });
  if (!existing) return null;

  return prisma.trade.update({
    where: { id: tradeId },
    data,
    include: tradeDetailInclude,
  });
}

export async function deleteUserTrade(userId: string, tradeId: string): Promise<boolean> {
  const result = await prisma.trade.deleteMany({ where: { id: tradeId, userId } });
  return result.count > 0;
}
