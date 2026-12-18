import { Prisma, type DailyJournal } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

export async function findDailyJournalByDate(
  userId: string,
  activityDate: Date,
): Promise<DailyJournal | null> {
  return prisma.dailyJournal.findUnique({
    where: {
      userId_activityDate: {
        userId,
        activityDate,
      },
    },
  });
}

export async function findUserDailyJournalById(
  userId: string,
  journalId: string,
): Promise<DailyJournal | null> {
  return prisma.dailyJournal.findFirst({
    where: { id: journalId, userId },
  });
}

export async function createDailyJournal(data: {
  userId: string;
  activityDate: Date;
  activityType: 'NO_TRADE' | 'TRADE';
  reason: string | null;
  reflection: string | null;
}): Promise<DailyJournal> {
  return prisma.dailyJournal.create({ data });
}

export async function updateUserDailyJournal(
  userId: string,
  journalId: string,
  data: Prisma.DailyJournalUpdateInput,
): Promise<DailyJournal | null> {
  const existing = await prisma.dailyJournal.findFirst({
    where: { id: journalId, userId },
    select: { id: true },
  });
  if (!existing) return null;
  return prisma.dailyJournal.update({
    where: { id: journalId },
    data,
  });
}

export async function deleteUserDailyJournal(userId: string, journalId: string): Promise<boolean> {
  const result = await prisma.dailyJournal.deleteMany({
    where: { id: journalId, userId },
  });
  return result.count > 0;
}

export async function listUserDailyJournals(
  userId: string,
  range: { from?: Date; to?: Date } = {},
): Promise<DailyJournal[]> {
  const where: Prisma.DailyJournalWhereInput = { userId };
  if (range.from || range.to) {
    where.activityDate = {
      ...(range.from ? { gte: range.from } : {}),
      ...(range.to ? { lte: range.to } : {}),
    };
  }
  return prisma.dailyJournal.findMany({
    where,
    orderBy: { activityDate: 'desc' },
  });
}

export async function findUserTradesInWindow(
  userId: string,
  wideStart: Date,
  wideEnd: Date,
): Promise<Array<{ id: string; entryTime: Date }>> {
  return prisma.trade.findMany({
    where: {
      userId,
      entryTime: {
        gte: wideStart,
        lte: wideEnd,
      },
    },
    select: { id: true, entryTime: true },
  });
}

export async function findAllUserTradeEntryTimes(
  userId: string,
): Promise<Array<{ entryTime: Date }>> {
  return prisma.trade.findMany({
    where: { userId },
    select: { entryTime: true },
  });
}

/**
 * Converts an existing NO_TRADE journal record for `(userId, activityDate)` into a `TRADE`
 * activity record (clearing the no-trade reason while preserving any reflection text).
 */
export async function promoteNoTradeJournalToTrade(
  userId: string,
  activityDate: Date,
): Promise<number> {
  const res = await prisma.dailyJournal.updateMany({
    where: {
      userId,
      activityDate,
      activityType: 'NO_TRADE',
    },
    data: {
      activityType: 'TRADE',
      reason: null,
    },
  });
  return res.count;
}
