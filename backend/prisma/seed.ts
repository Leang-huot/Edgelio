import { Prisma, type PrismaClient } from '@prisma/client';
import { pathToFileURL } from 'node:url';
import { hashPassword } from '../src/utils/password.js';

// Dev/test sample data. All emails use example.com and the throwaway password 'dev-only-password'.
export const SEED_EMAILS = ['seed.alex@example.com', 'seed.maya@example.com'];

// Contract size per 1.0 lot/unit, so P&L = price move x size x multiplier (account currency).
const MULTIPLIER: Record<string, number> = { XAUUSD: 100, EURUSD: 100000, GBPUSD: 100000, BTCUSD: 1 };

type SeedTrade = {
  account: string;
  instrument: string;
  direction: 'BUY' | 'SELL';
  entry: string;
  exit?: string;
  sl: string;
  tp: string;
  size: string;
  entryTime: string;
  minutes?: number;
  session: 'ASIAN' | 'LONDON' | 'NEWYORK';
  strategy: string;
  notes: string;
  beforeTradeNotes?: string;
  duringTradeNotes?: string;
  afterTradeNotes?: string;
};

const TRADES: SeedTrade[] = [
  // --- Alex / "IC Markets Live" (USD)
  {
    account: 'IC Markets Live',
    instrument: 'XAUUSD',
    direction: 'BUY',
    entry: '2650.50',
    exit: '2660.50',
    sl: '2645.50',
    tp: '2665.50',
    size: '0.10',
    entryTime: '2026-12-01T09:30:00Z',
    minutes: 45,
    session: 'LONDON',
    strategy: 'Liquidity Sweep',
    notes: 'Swept Asian low, reclaimed, clean 2R.',
    beforeTradeNotes: 'Asian session low resting at 2648 with bullish H4 structure. Waiting for London sweep and M15 reclaim.',
    duringTradeNotes: 'Price wicked below 2648 and closed back above 2650.50 with strong displacement. Held calmly without moving stop early.',
    afterTradeNotes: 'Clean 2R execution. Patience waiting for the M15 body close avoided early drawdown.',
  },
  {
    account: 'IC Markets Live',
    instrument: 'XAUUSD',
    direction: 'SELL',
    entry: '2672.00',
    exit: '2678.00',
    sl: '2678.00',
    tp: '2660.00',
    size: '0.10',
    entryTime: '2026-12-02T14:10:00Z',
    minutes: 25,
    session: 'NEWYORK',
    strategy: 'Range Reversal',
    notes: 'Stopped out on NFP-style spike.',
    beforeTradeNotes: 'Testing upper range boundary at 2672 ahead of NY open.',
    duringTradeNotes: 'High-impact USD release caused sudden spread expansion and fast wick.',
    afterTradeNotes: 'Stopped out on news spike. Rule reminder: stand aside 15 minutes before red-folder releases.',
  },
  { account: 'IC Markets Live', instrument: 'EURUSD', direction: 'BUY', entry: '1.05420', exit: '1.05880', sl: '1.05220', tp: '1.05900', size: '0.50', entryTime: '2026-12-03T08:05:00Z', minutes: 190, session: 'LONDON', strategy: 'Trend Pullback', notes: 'Pullback to 20 EMA on H1.' },
  { account: 'IC Markets Live', instrument: 'EURUSD', direction: 'SELL', entry: '1.06110', exit: '1.06260', sl: '1.06260', tp: '1.05800', size: '0.50', entryTime: '2026-12-04T13:40:00Z', minutes: 55, session: 'NEWYORK', strategy: 'Breakout', notes: 'Fakeout below support.' },
  { account: 'IC Markets Live', instrument: 'GBPUSD', direction: 'SELL', entry: '1.26800', exit: '1.26150', sl: '1.27100', tp: '1.26100', size: '0.30', entryTime: '2026-12-07T07:20:00Z', minutes: 240, session: 'LONDON', strategy: 'Trend Pullback', notes: 'Lower high into supply.' },
  { account: 'IC Markets Live', instrument: 'BTCUSD', direction: 'BUY', entry: '98500', exit: '97800', sl: '97800', tp: '101000', size: '0.05', entryTime: '2026-12-08T01:15:00Z', minutes: 300, session: 'ASIAN', strategy: 'Breakout', notes: 'Breakout failed, respected the stop.' },
  { account: 'IC Markets Live', instrument: 'BTCUSD', direction: 'BUY', entry: '96200', exit: '99100', sl: '95000', tp: '99500', size: '0.05', entryTime: '2026-12-09T02:00:00Z', minutes: 720, session: 'ASIAN', strategy: 'Liquidity Sweep', notes: 'Weekly low sweep.' },
  { account: 'IC Markets Live', instrument: 'XAUUSD', direction: 'BUY', entry: '2655.00', exit: '2655.20', sl: '2650.00', tp: '2665.00', size: '0.10', entryTime: '2026-12-10T10:00:00Z', minutes: 90, session: 'LONDON', strategy: 'Range Reversal', notes: 'Moved to breakeven then closed flat.' },
  { account: 'IC Markets Live', instrument: 'EURUSD', direction: 'BUY', entry: '1.05900', sl: '1.05700', tp: '1.06300', size: '0.40', entryTime: '2026-12-14T08:30:00Z', session: 'LONDON', strategy: 'Trend Pullback', notes: 'Still running.' },
  // --- Alex / "FTMO Challenge" (USD)
  { account: 'FTMO Challenge', instrument: 'XAUUSD', direction: 'SELL', entry: '2640.00', exit: '2628.00', sl: '2646.00', tp: '2628.00', size: '1.00', entryTime: '2026-12-03T15:00:00Z', minutes: 120, session: 'NEWYORK', strategy: 'Liquidity Sweep', notes: 'Hit TP exactly, 2R.' },
  { account: 'FTMO Challenge', instrument: 'GBPUSD', direction: 'BUY', entry: '1.27100', exit: '1.26550', sl: '1.26550', tp: '1.28000', size: '1.00', entryTime: '2026-12-08T09:00:00Z', minutes: 65, session: 'LONDON', strategy: 'Breakout', notes: 'Chased the breakout. Stop hit.' },
  { account: 'FTMO Challenge', instrument: 'XAUUSD', direction: 'BUY', entry: '2625.00', exit: '2631.00', sl: '2622.00', tp: '2631.00', size: '1.00', entryTime: '2026-12-11T13:30:00Z', minutes: 80, session: 'NEWYORK', strategy: 'Trend Pullback', notes: 'Hit TP, 2R.' },
  // --- Maya / "Exness Demo" (EUR)
  { account: 'Exness Demo', instrument: 'EURUSD', direction: 'SELL', entry: '1.06500', exit: '1.06000', sl: '1.06750', tp: '1.06000', size: '0.20', entryTime: '2026-12-02T08:45:00Z', minutes: 150, session: 'LONDON', strategy: 'Range Reversal', notes: 'Demo account test of range fade.' },
  { account: 'Exness Demo', instrument: 'XAUUSD', direction: 'BUY', entry: '2660.00', exit: '2654.00', sl: '2654.00', tp: '2672.00', size: '0.05', entryTime: '2026-12-09T12:00:00Z', minutes: 35, session: 'NEWYORK', strategy: 'Breakout', notes: 'Stopped out, size small on demo.' },
];

function toDecimal(n: number): Prisma.Decimal {
  return new Prisma.Decimal(n.toFixed(8));
}

function buildTradeFields(t: SeedTrade) {
  const sign = t.direction === 'BUY' ? 1 : -1;
  const mult = MULTIPLIER[t.instrument] ?? 1;
  const entryTime = new Date(t.entryTime);
  if (!t.exit) {
    return { outcome: 'OPEN', exitPrice: null, pnl: null, riskReward: null, exitTime: null, entryTime };
  }
  const size = Number(t.size);
  const pnlNum = (Number(t.exit) - Number(t.entry)) * sign * size * mult;
  const riskNum = Math.abs(Number(t.entry) - Number(t.sl)) * size * mult;
  const pnl = Math.round(pnlNum * 100) / 100;
  const outcome = Math.abs(pnl) < 5 ? 'BREAKEVEN' : pnl > 0 ? 'WIN' : 'LOSS';
  return {
    outcome,
    exitPrice: new Prisma.Decimal(t.exit),
    pnl: toDecimal(pnl),
    riskReward: new Prisma.Decimal((Math.round((pnl / riskNum) * 100) / 100).toFixed(4)),
    exitTime: new Date(entryTime.getTime() + (t.minutes ?? 30) * 60_000),
    entryTime,
  };
}

export async function runSeed(prisma: PrismaClient): Promise<void> {
  // Idempotent: removing the seed users cascades to their accounts, trades and images.
  await prisma.user.deleteMany({ where: { email: { in: SEED_EMAILS } } });

  const [alexHash, mayaHash] = await Promise.all([
    hashPassword('dev-only-password'),
    hashPassword('dev-only-password'),
  ]);
  const alex = await prisma.user.create({
    data: { email: SEED_EMAILS[0]!, passwordHash: alexHash, displayName: 'Alex Carter', timezone: 'America/New_York' },
  });
  const maya = await prisma.user.create({
    data: { email: SEED_EMAILS[1]!, passwordHash: mayaHash, displayName: 'Maya Chen', timezone: 'Asia/Phnom_Penh' },
  });

  const accounts = new Map<string, { id: string; userId: string }>();
  const accountDefs = [
    { user: alex, name: 'IC Markets Live', broker: 'IC Markets', currency: 'USD' },
    { user: alex, name: 'FTMO Challenge', broker: 'FTMO', currency: 'USD' },
    { user: maya, name: 'Exness Demo', broker: 'Exness', currency: 'EUR' },
  ];
  for (const a of accountDefs) {
    const created = await prisma.tradingAccount.create({
      data: { userId: a.user.id, name: a.name, broker: a.broker, currency: a.currency },
    });
    accounts.set(a.name, { id: created.id, userId: a.user.id });
  }

  const created = [];
  for (const t of TRADES) {
    const acc = accounts.get(t.account)!;
    created.push(
      await prisma.trade.create({
        data: {
          userId: acc.userId,
          accountId: acc.id,
          instrument: t.instrument,
          direction: t.direction,
          entryPrice: new Prisma.Decimal(t.entry),
          stopLoss: new Prisma.Decimal(t.sl),
          takeProfit: new Prisma.Decimal(t.tp),
          positionSize: new Prisma.Decimal(t.size),
          tradingSession: t.session,
          strategy: t.strategy,
          notes: t.notes,
          beforeTradeNotes: t.beforeTradeNotes ?? (!t.exit ? t.notes : null),
          duringTradeNotes: t.duringTradeNotes ?? null,
          afterTradeNotes: t.afterTradeNotes ?? (t.exit ? t.notes : null),
          ...buildTradeFields(t),
        },
      }),
    );
  }

  // Sample screenshot metadata (no real files exist behind these keys).
  const first = created[0]!;
  const sweep = created[6]!;
  await prisma.tradeImage.createMany({
    data: [
      { tradeId: first.id, storageKey: `users/${alex.id}/trades/${first.id}/entry.png`, originalFilename: 'xauusd-entry.png', mimeType: 'image/png', fileSize: BigInt(524288) },
      { tradeId: first.id, storageKey: `users/${alex.id}/trades/${first.id}/exit.png`, originalFilename: 'xauusd-exit.png', mimeType: 'image/png', fileSize: BigInt(498112) },
      { tradeId: sweep.id, storageKey: `users/${alex.id}/trades/${sweep.id}/setup.jpg`, originalFilename: 'btc-setup.jpg', mimeType: 'image/jpeg', fileSize: BigInt(312044) },
    ],
  });

  // Sample No Trade Day entries on non-trade dates for Alex.
  await prisma.dailyJournal.createMany({
    data: [
      {
        userId: alex.id,
        activityDate: new Date('2026-12-05T00:00:00.000Z'),
        activityType: 'NO_TRADE',
        reason: 'MARKET_CLOSED',
        reflection: 'Weekend review completed — marked key liquidity levels for next week.',
      },
      {
        userId: alex.id,
        activityDate: new Date('2026-12-12T00:00:00.000Z'),
        activityType: 'NO_TRADE',
        reason: 'NO_VALID_SETUP',
        reflection: 'Price stayed compressed inside mid-range all London session; preserved capital.',
      },
    ],
  });
}

// CLI entry: `npm run db:seed`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await import('dotenv/config');
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    await runSeed(prisma);
    console.log(`Seeded ${SEED_EMAILS.length} users, 3 accounts, ${TRADES.length} trades, 3 images.`);
  } finally {
    await prisma.$disconnect();
  }
}
