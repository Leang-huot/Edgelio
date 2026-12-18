import 'dotenv/config';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !/_test(\?|$)/.test(testUrl)) {
  throw new Error('TEST_DATABASE_URL must be set and point to a *_test database');
}
process.env.DATABASE_URL = testUrl;

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/config/prisma.js');
const { addCalendarDays, toUserDateKey } = await import('../src/utils/timezone.js');

const tag = `journals.${Date.now()}`;
const emailFor = (name: string) => `${tag}.${name}@example.com`;

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  return raw ? (raw.split(';')[0] ?? '') : '';
}

async function req(path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  if (init.cookie) headers.set('cookie', init.cookie);
  const res = await fetch(`${baseUrl}${path}`, { ...init, headers });
  const body = await res.json().catch(() => null);
  return { res, body, cookie: extractCookie(res) };
}

async function registerTestUser(name: string, timezone = 'UTC') {
  const r = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: emailFor(name), password: 'Strong-Password-123!' }),
  });
  assert.equal(r.res.status, 201);
  const userId = r.body.data.id as string;
  if (timezone !== 'UTC') {
    await prisma.user.update({ where: { id: userId }, data: { timezone } });
  }
  return { userId, cookie: r.cookie };
}

before(async () => {
  const app = createApp({ authRateLimitMax: 200 });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
});

describe('No Trade Day & Global Consistency Streak', () => {
  it('enforces authentication, strict schema validation, and user isolation', async () => {
    const unauth = await req('/daily-journals/streak');
    assert.equal(unauth.res.status, 401);

    const alice = await registerTestUser('alice');
    const bob = await registerTestUser('bob');

    // Rejects invalid calendar date (2026-02-30), invalid reason, and client-supplied userId
    const badDate = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: alice.cookie,
      body: JSON.stringify({ activityDate: '2026-02-30', reason: 'NO_VALID_SETUP' }),
    });
    assert.equal(badDate.res.status, 400);

    const badReason = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: alice.cookie,
      body: JSON.stringify({ activityDate: '2026-12-01', reason: 'SLEEPING' }),
    });
    assert.equal(badReason.res.status, 400);

    const injectedUser = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: alice.cookie,
      body: JSON.stringify({
        userId: bob.userId,
        activityDate: '2026-12-01',
        reason: 'NO_VALID_SETUP',
      }),
    });
    assert.equal(injectedUser.res.status, 400);

    // Rejects future date -> 422 FUTURE_ACTIVITY_DATE
    const todayUtc = toUserDateKey(new Date(), 'UTC');
    const tomorrowUtc = addCalendarDays(todayUtc, 1);
    const futureRes = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: alice.cookie,
      body: JSON.stringify({ activityDate: tomorrowUtc, reason: 'MARKET_CLOSED' }),
    });
    assert.equal(futureRes.res.status, 422);
    assert.equal(futureRes.body.error.code, 'FUTURE_ACTIVITY_DATE');

    // Create valid No Trade Day for Alice; verify Bob cannot see, edit, or delete it
    const created = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: alice.cookie,
      body: JSON.stringify({
        activityDate: '2026-12-01',
        reason: 'POOR_MARKET_CONDITIONS',
        reflection: 'Choppy price action ahead of FOMC.',
      }),
    });
    assert.equal(created.res.status, 201);
    assert.equal(created.body.data.activityType, 'NO_TRADE');
    assert.equal(created.body.data.reason, 'POOR_MARKET_CONDITIONS');
    const journalId = created.body.data.id as string;

    const bobList = await req('/daily-journals', { cookie: bob.cookie });
    assert.equal(bobList.res.status, 200);
    assert.equal(bobList.body.data.length, 0);

    const bobPatch = await req(`/daily-journals/${journalId}`, {
      method: 'PATCH',
      cookie: bob.cookie,
      body: JSON.stringify({ reflection: 'Tampered' }),
    });
    assert.equal(bobPatch.res.status, 404);

    const bobDel = await req(`/daily-journals/${journalId}`, {
      method: 'DELETE',
      cookie: bob.cookie,
    });
    assert.equal(bobDel.res.status, 404);
  });

  it('prevents duplicate No Trade Day submissions for the same user and date (409)', async () => {
    const userA = await registerTestUser('dupA');
    const userB = await registerTestUser('dupB');

    const first = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: userA.cookie,
      body: JSON.stringify({
        activityDate: '2026-12-05',
        reason: 'RISK_LIMIT_REACHED',
        reflection: 'Hit weekly drawdown cap, standing down.',
      }),
    });
    assert.equal(first.res.status, 201);

    // Duplicate for same user & date -> 409 DAILY_JOURNAL_EXISTS
    const dup = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: userA.cookie,
      body: JSON.stringify({
        activityDate: '2026-12-05',
        reason: 'OTHER',
      }),
    });
    assert.equal(dup.res.status, 409);
    assert.equal(dup.body.error.code, 'DAILY_JOURNAL_EXISTS');

    // Different user on same date succeeds
    const otherUser = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: userB.cookie,
      body: JSON.stringify({
        activityDate: '2026-12-05',
        reason: 'MARKET_CLOSED',
      }),
    });
    assert.equal(otherUser.res.status, 201);
  });

  it('handles trade-day conflicts in both directions without duplicate streak activity', async () => {
    const trader = await registerTestUser('conflict');

    // Direction 1: Trade recorded FIRST -> No Trade Day on same date is blocked (409 TRADE_ALREADY_RECORDED)
    const trade1 = await req('/trades', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        instrument: 'XAUUSD',
        direction: 'BUY',
        outcome: 'OPEN',
        entryTime: '2026-12-08T10:00:00Z',
      }),
    });
    assert.equal(trade1.res.status, 201);

    const blockedNoTrade = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        activityDate: '2026-12-08',
        reason: 'NO_VALID_SETUP',
      }),
    });
    assert.equal(blockedNoTrade.res.status, 409);
    assert.equal(blockedNoTrade.body.error.code, 'TRADE_ALREADY_RECORDED');

    // Direction 2 (Requirement 8): No Trade Day recorded FIRST -> user later takes a trade on that date
    const noTradeFirst = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        activityDate: '2026-12-09',
        reason: 'NO_VALID_SETUP',
        reflection: 'No London setup; staying patient for NY.',
      }),
    });
    assert.equal(noTradeFirst.res.status, 201);

    // Later on 2026-12-09, trader logs an afternoon trade
    const lateTrade = await req('/trades', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        instrument: 'EURUSD',
        direction: 'SELL',
        outcome: 'WIN',
        pnl: '120.00',
        entryTime: '2026-12-09T15:30:00Z',
        exitTime: '2026-12-09T16:45:00Z',
      }),
    });
    assert.equal(lateTrade.res.status, 201);

    // Verify daily_journals has exact 1 row for 2026-12-09, promoted to TRADE, reason cleared, reflection preserved
    const journals = await req('/daily-journals?from=2026-12-09&to=2026-12-09', {
      cookie: trader.cookie,
    });
    assert.equal(journals.res.status, 200);
    assert.equal(journals.body.data.length, 1);
    assert.equal(journals.body.data[0].activityType, 'TRADE');
    assert.equal(journals.body.data[0].reason, null);
    assert.equal(journals.body.data[0].reflection, 'No London setup; staying patient for NY.');

    // Verify streak counts 2026-12-08 and 2026-12-09 as exactly 2 total qualifying trade days (never double-counted)
    const streak = await req('/daily-journals/streak', { cookie: trader.cookie });
    assert.equal(streak.res.status, 200);
    assert.equal(streak.body.data.totalQualifyingDays, 2);
    assert.equal(streak.body.data.totalTradeDays, 2);
    assert.equal(streak.body.data.totalNoTradeDays, 0);
  });

  it('respects user IANA timezones (America/New_York vs Asia/Phnom_Penh) for trade date boundaries', async () => {
    // 2026-12-10T02:30:00Z is still 2026-12-09 21:30 EST in America/New_York!
    const nyTrader = await registerTestUser('ny', 'America/New_York');
    const nyTrade = await req('/trades', {
      method: 'POST',
      cookie: nyTrader.cookie,
      body: JSON.stringify({
        instrument: 'BTCUSD',
        direction: 'BUY',
        outcome: 'OPEN',
        entryTime: '2026-12-10T02:30:00Z',
      }),
    });
    assert.equal(nyTrade.res.status, 201);

    // In New York, 2026-12-09 has the trade (so No Trade Day on 2026-12-09 is rejected),
    // while 2026-12-10 has NO trade yet (so No Trade Day on 2026-12-10 succeeds!).
    const nyDec9 = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: nyTrader.cookie,
      body: JSON.stringify({ activityDate: '2026-12-09', reason: 'OTHER' }),
    });
    assert.equal(nyDec9.res.status, 409);
    assert.equal(nyDec9.body.error.code, 'TRADE_ALREADY_RECORDED');

    const nyDec10 = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: nyTrader.cookie,
      body: JSON.stringify({ activityDate: '2026-12-10', reason: 'NO_VALID_SETUP' }),
    });
    assert.equal(nyDec10.res.status, 201);

    // Conversely, 2026-12-09T18:30:00Z is already 2026-12-10 01:30 ICT in Asia/Phnom_Penh (UTC+7)!
    const khTrader = await registerTestUser('kh', 'Asia/Phnom_Penh');
    const khTrade = await req('/trades', {
      method: 'POST',
      cookie: khTrader.cookie,
      body: JSON.stringify({
        instrument: 'XAUUSD',
        direction: 'SELL',
        outcome: 'OPEN',
        entryTime: '2026-12-09T18:30:00Z',
      }),
    });
    assert.equal(khTrade.res.status, 201);

    const khDec10 = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: khTrader.cookie,
      body: JSON.stringify({ activityDate: '2026-12-10', reason: 'OTHER' }),
    });
    assert.equal(khDec10.res.status, 409);
    assert.equal(khDec10.body.error.code, 'TRADE_ALREADY_RECORDED');
  });

  it('calculates global streaks across multiple accounts, multiple daily trades, wins/losses, and No Trade Days', async () => {
    const trader = await registerTestUser('streaker', 'UTC');
    const today = toUserDateKey(new Date(), 'UTC');
    const dMinus1 = addCalendarDays(today, -1);
    const dMinus2 = addCalendarDays(today, -2);
    const dMinus3 = addCalendarDays(today, -3);
    // Gap at dMinus4 (missed day)
    const dMinus6 = addCalendarDays(today, -6);
    const dMinus7 = addCalendarDays(today, -7);
    const dMinus8 = addCalendarDays(today, -8);
    const dMinus9 = addCalendarDays(today, -9);

    // Create a second trading account to verify streak is global across accounts
    const acc2Res = await req('/accounts', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({ name: 'Prop Firm Account', currency: 'USD' }),
    });
    assert.equal(acc2Res.res.status, 201);
    const acc2Id = acc2Res.body.data.id as string;

    // Historical 4-day streak (dMinus9 .. dMinus6) before the gap on dMinus5 & dMinus4
    for (const d of [dMinus9, dMinus8, dMinus7, dMinus6]) {
      const r = await req('/daily-journals/no-trade', {
        method: 'POST',
        cookie: trader.cookie,
        body: JSON.stringify({ activityDate: d, reason: 'MARKET_CLOSED' }),
      });
      assert.equal(r.res.status, 201);
    }

    // Current run leading up to yesterday (dMinus3, dMinus2, dMinus1):
    // - dMinus3: TWO trades on default account (1 WIN, 1 LOSS) -> counts as 1 day
    await req('/trades', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        instrument: 'XAUUSD',
        direction: 'BUY',
        outcome: 'WIN',
        pnl: '200',
        entryTime: `${dMinus3}T09:00:00Z`,
        exitTime: `${dMinus3}T10:00:00Z`,
      }),
    });
    await req('/trades', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        instrument: 'XAUUSD',
        direction: 'SELL',
        outcome: 'LOSS',
        pnl: '-100',
        entryTime: `${dMinus3}T14:00:00Z`,
        exitTime: `${dMinus3}T15:00:00Z`,
      }),
    });

    // - dMinus2: No Trade Day
    const ntd = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        activityDate: dMinus2,
        reason: 'NO_VALID_SETUP',
        reflection: 'Stayed disciplined.',
      }),
    });
    assert.equal(ntd.res.status, 201);

    // - dMinus1: Losing trade on SECOND trading account (Prop Firm Account) -> losing trade still qualifies!
    const lossAcc2 = await req('/trades', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        accountId: acc2Id,
        instrument: 'EURUSD',
        direction: 'BUY',
        outcome: 'LOSS',
        pnl: '-50',
        entryTime: `${dMinus1}T11:00:00Z`,
        exitTime: `${dMinus1}T12:00:00Z`,
      }),
    });
    assert.equal(lossAcc2.res.status, 201);

    // Before today is logged: currentStreak is 3 (ending yesterday), longestStreak is 4, todayStatus is NONE
    const beforeToday = await req('/daily-journals/streak?historyDays=14', {
      cookie: trader.cookie,
    });
    assert.equal(beforeToday.res.status, 200);
    assert.equal(beforeToday.body.data.currentStreak, 3);
    assert.equal(beforeToday.body.data.longestStreak, 4);
    assert.equal(beforeToday.body.data.todayStatus, 'NONE');
    assert.equal(beforeToday.body.data.totalQualifyingDays, 7);
    assert.equal(beforeToday.body.data.totalTradeDays, 2);
    assert.equal(beforeToday.body.data.totalNoTradeDays, 5);

    // Now confirm No Trade Day for TODAY -> currentStreak advances to 4!
    const todayNtd = await req('/daily-journals/no-trade', {
      method: 'POST',
      cookie: trader.cookie,
      body: JSON.stringify({
        reason: 'POOR_MARKET_CONDITIONS',
        reflection: 'Low volume holiday session.',
      }),
    });
    assert.equal(todayNtd.res.status, 201);
    assert.equal(todayNtd.body.data.activityDate, today);

    const afterToday = await req('/daily-journals/streak?historyDays=14', {
      cookie: trader.cookie,
    });
    assert.equal(afterToday.res.status, 200);
    assert.equal(afterToday.body.data.currentStreak, 4);
    assert.equal(afterToday.body.data.longestStreak, 4);
    assert.equal(afterToday.body.data.todayStatus, 'NO_TRADE');
    assert.equal(afterToday.body.data.history[0].date, today);
    assert.equal(afterToday.body.data.history[0].activityType, 'NO_TRADE');
    assert.equal(afterToday.body.data.history[0].reason, 'POOR_MARKET_CONDITIONS');
    assert.equal(afterToday.body.data.history[3].date, dMinus3);
    assert.equal(afterToday.body.data.history[3].activityType, 'TRADE');
    assert.equal(afterToday.body.data.history[3].tradeCount, 2);
  });
});
