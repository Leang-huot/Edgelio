import 'dotenv/config';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

// Tests run against the dedicated test database, never the dev database.
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !/_test(\?|$)/.test(testUrl)) throw new Error('TEST_DATABASE_URL must be set and point to a *_test database');
process.env.DATABASE_URL = testUrl;

const { PrismaClient, Prisma } = await import('@prisma/client');
const { runSeed, SEED_EMAILS } = await import('../prisma/seed.js');
const { rollbackLatest } = await import('../scripts/db-rollback.js');

const prisma = new PrismaClient();
const D = (v: string) => new Prisma.Decimal(v);

/** Asserts a query is rejected by the database and the error mentions `pattern`. */
async function rejectsWith(p: Promise<unknown>, pattern: RegExp) {
  await assert.rejects(p, (e: Error) => pattern.test(e.message));
}

let seq = 0;
async function makeUserWithAccount(tag: string, currency = 'USD') {
  const email = `t${Date.now()}${seq++}.${tag}@example.com`;
  const user = await prisma.user.create({ data: { email, passwordHash: 'x' } });
  const account = await prisma.tradingAccount.create({ data: { userId: user.id, name: `acct-${tag}`, currency } });
  return { user, account };
}

const baseTrade = (userId: string, accountId: string) => ({
  userId,
  accountId,
  instrument: 'XAUUSD',
  direction: 'BUY',
  entryPrice: D('2650.50'),
  entryTime: new Date('2026-12-10T09:30:00Z'),
});

// Raw insert that bypasses Prisma's client-side typing, to hit DB constraints directly.
const rawTrade = (userId: string, accountId: string, over: Record<string, string>) => {
  const row: Record<string, string> = {
    user_id: userId, account_id: accountId, instrument: "'XAUUSD'", direction: "'BUY'",
    entry_price: '2650.5', outcome: "'OPEN'", entry_time: "'2026-12-10T09:30:00Z'", ...over,
  };
  const cols = Object.keys(row).map((c) => `"${c}"`).join(',');
  const vals = Object.entries(row)
    .map(([k, v]) => (k === 'user_id' || k === 'account_id' ? `'${v}'::uuid` : v))
    .join(',');
  return prisma.$executeRawUnsafe(`INSERT INTO trades (${cols}) VALUES (${vals})`);
};

before(async () => {
  await runSeed(prisma);
});
after(async () => {
  await prisma.user.deleteMany({ where: { email: { in: SEED_EMAILS } } });
  await prisma.user.deleteMany({ where: { email: { endsWith: '@example.com' }, displayName: null, passwordHash: 'x' } });
  await prisma.$disconnect();
});

describe('connectivity', () => {
  it('connects as the limited app role to the test database', async () => {
    const [row] = await prisma.$queryRaw<{ u: string; d: string }[]>`SELECT current_user AS u, current_database() AS d`;
    assert.equal(row!.u, 'edgelio');
    assert.equal(row!.d, 'edgelio_test');
  });
});

describe('schema', () => {
  it('stores money/price columns as NUMERIC, never float', async () => {
    const rows = await prisma.$queryRaw<{ column_name: string; data_type: string }[]>`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_name = 'trades' AND column_name IN ('entry_price','exit_price','stop_loss','take_profit','position_size','pnl','risk_reward')`;
    assert.equal(rows.length, 7);
    for (const r of rows) assert.equal(r.data_type, 'numeric', r.column_name);
  });
  it('stores the three structured trade note columns as TEXT', async () => {
    const rows = await prisma.$queryRaw<{ column_name: string; data_type: string }[]>`
      SELECT column_name, data_type FROM information_schema.columns
      WHERE table_name = 'trades' AND column_name IN ('before_trade_notes','during_trade_notes','after_trade_notes')`;
    assert.equal(rows.length, 3);
    for (const r of rows) assert.equal(r.data_type, 'text', r.column_name);
  });
  it('has the expected indexes', async () => {
    const rows = await prisma.$queryRaw<{ indexname: string }[]>`SELECT indexname FROM pg_indexes WHERE schemaname='public'`;
    const names = rows.map((r) => r.indexname);
    for (const n of ['users_email_key', 'trades_user_id_entry_time_idx', 'trades_user_id_outcome_idx', 'trades_user_id_instrument_entry_time_idx', 'trades_account_id_entry_time_idx', 'trade_images_trade_id_idx', 'trading_accounts_user_id_name_key', 'daily_journals_user_id_activity_date_key', 'daily_journals_user_id_activity_date_idx']) {
      assert.ok(names.includes(n), `missing index ${n}`);
    }
  });
});

describe('seed data', () => {
  it('stores 2 users, 3 accounts, 14 trades, 3 images', async () => {
    const users = await prisma.user.findMany({ where: { email: { in: SEED_EMAILS } } });
    assert.equal(users.length, 2);
    const ids = users.map((u) => u.id);
    assert.equal(await prisma.tradingAccount.count({ where: { userId: { in: ids } } }), 3);
    assert.equal(await prisma.trade.count({ where: { userId: { in: ids } } }), 14);
    assert.equal(await prisma.tradeImage.count({ where: { trade: { userId: { in: ids } } } }), 3);
  });
  it('covers BUY/SELL, WIN/LOSS/BREAKEVEN/OPEN, several strategies and currencies', async () => {
    const trades = await prisma.trade.findMany({ where: { user: { email: { in: SEED_EMAILS } } }, include: { account: true } });
    const set = (f: (t: (typeof trades)[number]) => string) => new Set(trades.map(f));
    assert.deepEqual([...set((t) => t.direction)].sort(), ['BUY', 'SELL']);
    assert.deepEqual([...set((t) => t.outcome)].sort(), ['BREAKEVEN', 'LOSS', 'OPEN', 'WIN']);
    assert.ok(set((t) => t.strategy ?? '').size >= 4);
    assert.deepEqual([...set((t) => t.account.currency)].sort(), ['EUR', 'USD']);
  });
  it('keeps exact decimal values and internally consistent P&L signs', async () => {
    const t = await prisma.trade.findFirstOrThrow({
      where: { user: { email: SEED_EMAILS[0]! }, instrument: 'XAUUSD', entryTime: new Date('2026-12-01T09:30:00Z') },
    });
    assert.equal(t.entryPrice.toFixed(2), '2650.50');
    assert.equal(t.pnl!.toFixed(2), '100.00'); // (2660.50-2650.50) x 0.10 lots x 100 oz
    const all = await prisma.trade.findMany({ where: { user: { email: { in: SEED_EMAILS } } } });
    for (const x of all) {
      if (x.outcome === 'WIN') assert.ok(x.pnl!.gt(0));
      if (x.outcome === 'LOSS') assert.ok(x.pnl!.lt(0));
      if (x.outcome === 'OPEN') assert.equal(x.pnl, null);
    }
  });
  it('is idempotent (re-running does not duplicate)', async () => {
    await runSeed(prisma);
    assert.equal(await prisma.user.count({ where: { email: { in: SEED_EMAILS } } }), 2);
    assert.equal(await prisma.trade.count({ where: { user: { email: { in: SEED_EMAILS } } } }), 14);
  });
});

describe('CRUD', () => {
  it('creates, reads, updates and deletes a trade', async () => {
    const { user, account } = await makeUserWithAccount('crud');
    const created = await prisma.trade.create({ data: baseTrade(user.id, account.id) });
    assert.equal(created.outcome, 'OPEN'); // DB default
    assert.ok(created.createdAt instanceof Date);

    const read = await prisma.trade.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(read.instrument, 'XAUUSD');

    const closed = await prisma.trade.update({
      where: { id: created.id },
      data: { outcome: 'WIN', exitPrice: D('2660.50'), exitTime: new Date('2026-12-10T10:15:00Z'), pnl: D('100.00') },
    });
    assert.equal(closed.outcome, 'WIN');
    assert.ok(closed.updatedAt.getTime() >= created.updatedAt.getTime());

    await prisma.trade.delete({ where: { id: created.id } });
    assert.equal(await prisma.trade.findUnique({ where: { id: created.id } }), null);
  });
  it('scopes queries to the owning user', async () => {
    const a = await makeUserWithAccount('iso-a');
    const b = await makeUserWithAccount('iso-b');
    const tradeA = await prisma.trade.create({ data: baseTrade(a.user.id, a.account.id) });
    const asB = await prisma.trade.findFirst({ where: { id: tradeA.id, userId: b.user.id } });
    assert.equal(asB, null);
  });
});

describe('foreign keys', () => {
  it('rejects a trade for a non-existent account', async () => {
    const { user } = await makeUserWithAccount('fk1');
    await rejectsWith(prisma.trade.create({ data: baseTrade(user.id, '00000000-0000-4000-8000-000000000000') }), /foreign key|trades_account_id_user_id_fkey/i);
  });
  it("rejects a trade that uses another user's account (composite FK)", async () => {
    const a = await makeUserWithAccount('fk2a');
    const b = await makeUserWithAccount('fk2b');
    await rejectsWith(prisma.trade.create({ data: baseTrade(b.user.id, a.account.id) }), /foreign key|trades_account_id_user_id_fkey/i);
  });
  it('rejects an image for a non-existent trade', async () => {
    await rejectsWith(
      prisma.tradeImage.create({ data: { tradeId: '00000000-0000-4000-8000-000000000000', storageKey: 'k', mimeType: 'image/png', fileSize: BigInt(1) } }),
      /foreign key|trade_images_trade_id_fkey/i,
    );
  });
  it('blocks deleting an account that still has trades', async () => {
    const { user, account } = await makeUserWithAccount('fk3');
    await prisma.trade.create({ data: baseTrade(user.id, account.id) });
    await rejectsWith(prisma.tradingAccount.delete({ where: { id: account.id } }), /foreign key|trades_account_id_user_id_fkey/i);
  });
  it('cascades: deleting a trade removes its images', async () => {
    const { user, account } = await makeUserWithAccount('fk4');
    const t = await prisma.trade.create({ data: baseTrade(user.id, account.id) });
    await prisma.tradeImage.create({ data: { tradeId: t.id, storageKey: `k/${t.id}`, mimeType: 'image/png', fileSize: BigInt(10) } });
    await prisma.trade.delete({ where: { id: t.id } });
    assert.equal(await prisma.tradeImage.count({ where: { tradeId: t.id } }), 0);
  });
  it('cascades: deleting a user removes accounts, trades, images, and daily journals', async () => {
    const { user, account } = await makeUserWithAccount('fk5');
    const t = await prisma.trade.create({ data: baseTrade(user.id, account.id) });
    await prisma.tradeImage.create({ data: { tradeId: t.id, storageKey: `k/${t.id}`, mimeType: 'image/png', fileSize: BigInt(10) } });
    await prisma.dailyJournal.create({
      data: {
        userId: user.id,
        activityDate: new Date('2026-12-09T00:00:00.000Z'),
        activityType: 'NO_TRADE',
        reason: 'NO_VALID_SETUP',
      },
    });
    await prisma.user.delete({ where: { id: user.id } });
    assert.equal(await prisma.tradingAccount.count({ where: { userId: user.id } }), 0);
    assert.equal(await prisma.trade.count({ where: { userId: user.id } }), 0);
    assert.equal(await prisma.tradeImage.count({ where: { tradeId: t.id } }), 0);
    assert.equal(await prisma.dailyJournal.count({ where: { userId: user.id } }), 0);
  });
});

describe('constraints reject invalid data', () => {
  let u: Awaited<ReturnType<typeof makeUserWithAccount>>;
  before(async () => {
    u = await makeUserWithAccount('chk');
  });
  const cases: [string, Record<string, string>, RegExp][] = [
    ['invalid direction', { direction: "'HOLD'" }, /trades_direction_chk/],
    // exit fields supplied so ONLY the outcome check can fail
    ['invalid outcome', { outcome: "'MAYBE'", exit_price: '1', exit_time: "'2026-12-10T10:00:00Z'", pnl: '1' }, /trades_outcome_chk/],
    ['zero entry price', { entry_price: '0' }, /trades_entry_price_positive_chk/],
    ['negative stop loss', { stop_loss: '-1' }, /trades_stop_loss_positive_chk/],
    ['negative position size', { position_size: '-0.1' }, /trades_position_size_positive_chk/],
    ['exit before entry', { exit_time: "'2026-12-10T09:00:00Z'" }, /trades_exit_after_entry_chk/],
    ['closed trade without exit time/pnl', { outcome: "'WIN'" }, /trades_closed_requires_exit_chk/],
    ['blank instrument', { instrument: "'   '" }, /trades_instrument_not_blank_chk/],
    ['instrument too long', { instrument: `'${'X'.repeat(33)}'` }, /too long|value too long/i],
  ];
  for (const [name, over, re] of cases) {
    it(`trades: ${name}`, async () => rejectsWith(rawTrade(u.user.id, u.account.id, over), re));
  }

  it('accepts a valid closed trade without entry/exit prices (control)', async () => {
    const n = await rawTrade(u.user.id, u.account.id, {
      entry_price: 'NULL', outcome: "'WIN'", exit_time: "'2026-12-10T10:00:00Z'", pnl: '100',
    });
    assert.equal(n, 1);
  });
  it('users: duplicate email', async () => {
    const email = `dup${Date.now()}@example.com`;
    await prisma.user.create({ data: { email, passwordHash: 'x' } });
    await rejectsWith(prisma.user.create({ data: { email, passwordHash: 'x' } }), /Unique constraint|users_email_key/i);
  });
  it('users: uppercase email', async () => {
    await rejectsWith(prisma.user.create({ data: { email: `UP${Date.now()}@Example.com`, passwordHash: 'x' } }), /users_email_lowercase_chk/);
  });
  it('accounts: duplicate name per user', async () => {
    await rejectsWith(prisma.tradingAccount.create({ data: { userId: u.user.id, name: u.account.name } }), /Unique constraint|trading_accounts_user_id_name_key/i);
  });
  it('accounts: bad currency code', async () => {
    await rejectsWith(prisma.tradingAccount.create({ data: { userId: u.user.id, name: 'bad-cur', currency: 'usd' } }), /trading_accounts_currency_iso_chk/);
  });
  it('images: non-positive file size', async () => {
    const t = await prisma.trade.create({ data: baseTrade(u.user.id, u.account.id) });
    await rejectsWith(prisma.tradeImage.create({ data: { tradeId: t.id, storageKey: 'k', mimeType: 'image/png', fileSize: BigInt(0) } }), /trade_images_file_size_positive_chk/);
  });
  it('daily_journals: duplicate (user_id, activity_date) and invalid reason/type constraints', async () => {
    const date = new Date('2026-12-06T00:00:00.000Z');
    await prisma.dailyJournal.create({
      data: { userId: u.user.id, activityDate: date, activityType: 'NO_TRADE', reason: 'MARKET_CLOSED' },
    });
    await rejectsWith(
      prisma.dailyJournal.create({
        data: { userId: u.user.id, activityDate: date, activityType: 'NO_TRADE', reason: 'OTHER' },
      }),
      /Unique constraint|daily_journals_user_id_activity_date_key/i,
    );
    await rejectsWith(
      prisma.$executeRawUnsafe(
        `INSERT INTO "daily_journals" ("user_id", "activity_date", "activity_type", "reason") VALUES ('${u.user.id}'::uuid, '2026-12-07', 'NO_TRADE', 'BAD_REASON')`,
      ),
      /daily_journals_reason_chk/,
    );
    await rejectsWith(
      prisma.$executeRawUnsafe(
        `INSERT INTO "daily_journals" ("user_id", "activity_date", "activity_type", "reason") VALUES ('${u.user.id}'::uuid, '2026-12-07', 'NO_TRADE', NULL)`,
      ),
      /daily_journals_type_reason_consistency_chk/,
    );
    await rejectsWith(
      prisma.$executeRawUnsafe(
        `INSERT INTO "daily_journals" ("user_id", "activity_date", "activity_type", "reason") VALUES ('${u.user.id}'::uuid, '2026-12-07', 'TRADE', 'OTHER')`,
      ),
      /daily_journals_type_reason_consistency_chk/,
    );
  });
});

describe('migration rollback safety', () => {
  it('refuses to roll back a database that is not *_dev / *_test', async () => {
    // Guard logic is exercised on the test DB name; a fake non-matching client is simulated.
    const fake = { $queryRaw: async () => [{ current_database: 'edgelio_prod' }] } as unknown as InstanceType<typeof PrismaClient>;
    await assert.rejects(rollbackLatest(fake), /Refusing to roll back/);
  });
});
