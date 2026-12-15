import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError, notFound } from '../../utils/app-error.js';
import type { AnalyticsPeriod, OverviewQuery, PerformanceQuery } from './analytics.schemas.js';

function assertDateRange(from?: Date, to?: Date) {
  if (from && to && to.getTime() <= from.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The request contains invalid fields', [
      { field: 'to', message: 'to must be later than from' },
    ]);
  }
}

async function resolveCurrency(userId: string, accountId?: string): Promise<string> {
  if (accountId) {
    const account = await prisma.tradingAccount.findFirst({
      where: { id: accountId, userId },
      select: { currency: true },
    });
    if (!account) throw notFound('Trading account');
    return account.currency;
  }
  const account = await prisma.tradingAccount.findFirst({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    select: { currency: true },
  });
  return account?.currency ?? 'USD';
}

function safeTimezone(tz: string | undefined): string {
  if (!tz) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
    return tz;
  } catch {
    return 'UTC';
  }
}

/**
 * Returns the bucket key (YYYY-MM-DD) for a UTC Date in the given IANA timezone.
 * Weeks start on Monday (ISO-8601 convention).
 */
function bucketStartKey(date: Date, period: AnalyticsPeriod, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = Number(parts.find((p) => p.type === 'year')!.value);
  const month = Number(parts.find((p) => p.type === 'month')!.value);
  const day = Number(parts.find((p) => p.type === 'day')!.value);

  const pad = (n: number) => String(n).padStart(2, '0');

  if (period === 'month') {
    return `${year}-${pad(month)}-01`;
  }
  if (period === 'day') {
    return `${year}-${pad(month)}-${pad(day)}`;
  }

  // Monday-start week calculation in calendar date space (UTC midday avoids DST shifts).
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const dow = d.getUTCDay(); // 0=Sun, 1=Mon ... 6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export async function getOverview(userId: string, query: OverviewQuery) {
  assertDateRange(query.from, query.to);

  const where: Prisma.TradeWhereInput = { userId };
  if (query.from || query.to) {
    where.entryTime = {
      ...(query.from ? { gte: query.from } : {}),
      ...(query.to ? { lt: query.to } : {}),
    };
  }
  if (query.accountId) where.accountId = query.accountId;
  if (query.instrument) where.instrument = { equals: query.instrument, mode: 'insensitive' };

  const [trades, currency] = await Promise.all([
    prisma.trade.findMany({
      where,
      select: { outcome: true, pnl: true, riskReward: true },
    }),
    resolveCurrency(userId, query.accountId),
  ]);

  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let openTrades = 0;
  let netPnl = new Prisma.Decimal(0);
  let grossProfit = new Prisma.Decimal(0);
  let grossLoss = new Prisma.Decimal(0);
  let rrSum = new Prisma.Decimal(0);
  let rrCount = 0;

  for (const t of trades) {
    if (t.outcome === 'WIN') wins++;
    else if (t.outcome === 'LOSS') losses++;
    else if (t.outcome === 'BREAKEVEN') breakeven++;
    else openTrades++;

    if (t.pnl !== null) {
      netPnl = netPnl.plus(t.pnl);
      if (t.pnl.gt(0)) grossProfit = grossProfit.plus(t.pnl);
      else if (t.pnl.lt(0)) grossLoss = grossLoss.plus(t.pnl.abs());
    }

    if (t.riskReward !== null) {
      rrSum = rrSum.plus(t.riskReward);
      rrCount++;
    }
  }

  const decided = wins + losses;
  const winRate = decided > 0 ? Math.round((wins / decided) * 10000) / 100 : null;
  const avgRiskReward = rrCount > 0 ? Math.round(rrSum.div(rrCount).toNumber() * 100) / 100 : null;
  const profitFactor = grossLoss.gt(0)
    ? Math.round(grossProfit.div(grossLoss).toNumber() * 100) / 100
    : null;

  return {
    totalTrades: trades.length,
    wins,
    losses,
    breakeven,
    openTrades,
    winRate,
    netPnl: netPnl.toFixed(2),
    avgRiskReward,
    profitFactor,
    currency,
  };
}

export async function getPerformance(userId: string, timezone: string, query: PerformanceQuery) {
  assertDateRange(query.from, query.to);
  const tz = safeTimezone(timezone);

  const where: Prisma.TradeWhereInput = { userId };
  if (query.from || query.to) {
    where.entryTime = {
      ...(query.from ? { gte: query.from } : {}),
      ...(query.to ? { lt: query.to } : {}),
    };
  }
  if (query.accountId) where.accountId = query.accountId;

  const [trades, currency] = await Promise.all([
    prisma.trade.findMany({
      where,
      select: { entryTime: true, outcome: true, pnl: true },
      orderBy: { entryTime: 'asc' },
    }),
    resolveCurrency(userId, query.accountId),
  ]);

  const buckets = new Map<
    string,
    {
      periodStart: string;
      totalTrades: number;
      wins: number;
      losses: number;
      breakeven: number;
      openTrades: number;
      netPnl: Prisma.Decimal;
    }
  >();

  for (const t of trades) {
    const key = bucketStartKey(t.entryTime, query.period, tz);
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        periodStart: `${key}T00:00:00Z`,
        totalTrades: 0,
        wins: 0,
        losses: 0,
        breakeven: 0,
        openTrades: 0,
        netPnl: new Prisma.Decimal(0),
      };
      buckets.set(key, bucket);
    }

    bucket.totalTrades++;
    if (t.outcome === 'WIN') bucket.wins++;
    else if (t.outcome === 'LOSS') bucket.losses++;
    else if (t.outcome === 'BREAKEVEN') bucket.breakeven++;
    else bucket.openTrades++;

    if (t.pnl !== null) {
      bucket.netPnl = bucket.netPnl.plus(t.pnl);
    }
  }

  const sorted = [...buckets.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, b]) => b);

  let cumulative = new Prisma.Decimal(0);
  const data = sorted.map((b) => {
    cumulative = cumulative.plus(b.netPnl);
    return {
      periodStart: b.periodStart,
      totalTrades: b.totalTrades,
      wins: b.wins,
      losses: b.losses,
      breakeven: b.breakeven,
      openTrades: b.openTrades,
      netPnl: b.netPnl.toFixed(2),
      cumulativePnl: cumulative.toFixed(2),
    };
  });

  return {
    data,
    meta: {
      period: query.period,
      timezone: tz,
      weekStartsOn: 'monday',
      currency,
    },
  };
}
