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

const tag = `trades.${Date.now()}`;
const emailFor = (name: string) => `${tag}.${name}@example.com`;

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let aliceCookie = '';
let aliceId = '';
let bobCookie = '';
let bobId = '';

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

before(async () => {
  const app = createApp({ authRateLimitMax: 200 });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      resolve();
    });
  });

  const a = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: emailFor('alice'), password: 'Strong-Password-123!' }),
  });
  assert.equal(a.res.status, 201);
  aliceCookie = a.cookie;
  aliceId = a.body.data.id;

  const b = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: emailFor('bob'), password: 'Strong-Password-123!' }),
  });
  assert.equal(b.res.status, 201);
  bobCookie = b.cookie;
  bobId = b.body.data.id;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
});

describe('trades CRUD and ownership', () => {
  let tradeId = '';

  it('rejects unauthenticated access to /trades', async () => {
    const r = await req('/trades');
    assert.equal(r.res.status, 401);
  });

  it('creates an OPEN trade using default account and returns decimal strings', async () => {
    const r = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        instrument: 'XAUUSD',
        direction: 'BUY',
        entryPrice: '2650.50',
        stopLoss: '2645.50',
        takeProfit: '2665.50',
        positionSize: '0.10',
        outcome: 'OPEN',
        entryTime: '2026-12-10T09:30:00Z',
        tradingSession: 'LONDON',
        strategy: 'Liquidity Sweep',
        notes: 'Initial open trade',
        beforeTradeNotes: 'Bullish H4 bias, waiting for Asian low sweep.',
        duringTradeNotes: 'Entered after M15 displacement candle.',
      }),
    });

    assert.equal(r.res.status, 201);
    assert.equal(r.body.data.instrument, 'XAUUSD');
    assert.equal(r.body.data.direction, 'BUY');
    assert.equal(r.body.data.entryPrice, '2650.5');
    assert.equal(r.body.data.outcome, 'OPEN');
    assert.equal(r.body.data.currency, 'USD');
    assert.equal(r.body.data.beforeTradeNotes, 'Bullish H4 bias, waiting for Asian low sweep.');
    assert.equal(r.body.data.duringTradeNotes, 'Entered after M15 displacement candle.');
    assert.equal(r.body.data.afterTradeNotes, null);
    assert.ok(r.body.data.accountId);
    tradeId = r.body.data.id;
  });

  it('creates a closed WIN trade with exitPrice, exitTime, pnl, and riskReward', async () => {
    const r = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        instrument: 'EURUSD',
        direction: 'SELL',
        entryPrice: '1.06110',
        exitPrice: '1.05810',
        positionSize: '0.50',
        outcome: 'WIN',
        pnl: '150.00',
        riskReward: '2.50',
        entryTime: '2026-12-11T10:00:00Z',
        exitTime: '2026-12-11T12:00:00Z',
      }),
    });

    assert.equal(r.res.status, 201);
    assert.equal(r.body.data.outcome, 'WIN');
    assert.equal(r.body.data.pnl, '150');
    assert.equal(r.body.data.riskReward, '2.5');
  });

  it('allows creating a closed trade without entryPrice, exitPrice, positionSize, stopLoss, or takeProfit', async () => {
    const r = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        instrument: 'GBPUSD',
        direction: 'BUY',
        outcome: 'WIN',
        pnl: '50.00',
        entryTime: '2026-12-12T08:00:00Z',
        exitTime: '2026-12-12T09:00:00Z',
      }),
    });

    assert.equal(r.res.status, 201);
    assert.equal(r.body.data.entryPrice, null);
    assert.equal(r.body.data.exitPrice, null);
    assert.equal(r.body.data.positionSize, null);
    assert.equal(r.body.data.stopLoss, null);
    assert.equal(r.body.data.takeProfit, null);

    // Clean up so list/pagination counts below stay unchanged.
    const del = await req(`/trades/${r.body.data.id}`, { method: 'DELETE', cookie: aliceCookie });
    assert.equal(del.res.status, 204);
  });

  it('enforces validation and business rules (400 / 422)', async () => {
    // Closed trade missing exitPrice/exitTime/pnl -> 422
    const closedMissing = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        instrument: 'XAUUSD',
        direction: 'BUY',
        entryPrice: '2650.50',
        outcome: 'WIN',
        entryTime: '2026-12-10T09:30:00Z',
      }),
    });
    assert.equal(closedMissing.res.status, 422);
    assert.equal(closedMissing.body.error.code, 'BUSINESS_RULE_VIOLATION');

    // exitTime before entryTime -> 422
    const badExitTime = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        instrument: 'XAUUSD',
        direction: 'BUY',
        entryPrice: '2650.50',
        exitPrice: '2660.00',
        pnl: '95.00',
        outcome: 'WIN',
        entryTime: '2026-12-10T10:00:00Z',
        exitTime: '2026-12-10T09:00:00Z',
      }),
    });
    assert.equal(badExitTime.res.status, 422);

    // Non-positive entryPrice -> 400
    const badPrice = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        instrument: 'XAUUSD',
        direction: 'BUY',
        entryPrice: '-10',
        entryTime: '2026-12-10T10:00:00Z',
      }),
    });
    assert.equal(badPrice.res.status, 400);

    // Rejects client-supplied userId (strict schema)
    const withUserId = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        userId: bobId,
        instrument: 'XAUUSD',
        direction: 'BUY',
        entryPrice: '2650',
        entryTime: '2026-12-10T10:00:00Z',
      }),
    });
    assert.equal(withUserId.res.status, 400);
  });

  it('prevents creating a trade against another user account', async () => {
    const bobAccount = await prisma.tradingAccount.findFirstOrThrow({ where: { userId: bobId } });
    const r = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        accountId: bobAccount.id,
        instrument: 'XAUUSD',
        direction: 'BUY',
        entryPrice: '2650',
        entryTime: '2026-12-10T10:00:00Z',
      }),
    });
    assert.equal(r.res.status, 404);
  });

  it('lists only the current user trades with filtering, date range, sorting, and pagination', async () => {
    // Bob sees 0 trades even though Alice has 2.
    const bobList = await req('/trades', { cookie: bobCookie });
    assert.equal(bobList.res.status, 200);
    assert.equal(bobList.body.data.length, 0);
    assert.equal(bobList.body.meta.total, 0);

    // Alice sees her 2 trades sorted entryTime:desc by default.
    const aliceList = await req('/trades', { cookie: aliceCookie });
    assert.equal(aliceList.res.status, 200);
    assert.equal(aliceList.body.data.length, 2);
    assert.equal(aliceList.body.meta.total, 2);
    assert.equal(aliceList.body.data[0].instrument, 'EURUSD');

    // Filter by outcome & instrument (case-insensitive)
    const filtered = await req('/trades?outcome=OPEN&instrument=xauusd', { cookie: aliceCookie });
    assert.equal(filtered.res.status, 200);
    assert.equal(filtered.body.data.length, 1);
    assert.equal(filtered.body.data[0].id, tradeId);

    // Inclusive from, exclusive to
    const range = await req(
      '/trades?from=2026-12-10T09:30:00Z&to=2026-12-11T10:00:00Z',
      { cookie: aliceCookie },
    );
    assert.equal(range.res.status, 200);
    assert.equal(range.body.data.length, 1);
    assert.equal(range.body.data[0].id, tradeId);

    // Pagination
    const page2 = await req('/trades?page=2&limit=1&sort=entryTime:asc', { cookie: aliceCookie });
    assert.equal(page2.res.status, 200);
    assert.equal(page2.body.data.length, 1);
    assert.equal(page2.body.meta.page, 2);
    assert.equal(page2.body.meta.total, 2);
    assert.equal(page2.body.data[0].instrument, 'EURUSD');
  });

  it('gets a single trade with images for owner, returns 404 for other user', async () => {
    const owner = await req(`/trades/${tradeId}`, { cookie: aliceCookie });
    assert.equal(owner.res.status, 200);
    assert.equal(owner.body.data.id, tradeId);
    assert.deepEqual(owner.body.data.images, []);

    const other = await req(`/trades/${tradeId}`, { cookie: bobCookie });
    assert.equal(other.res.status, 404);

    const invalidId = await req('/trades/not-a-uuid', { cookie: aliceCookie });
    assert.equal(invalidId.res.status, 400);
  });

  it('updates a trade for owner, enforces merged business rules, blocks other user', async () => {
    // Other user cannot patch
    const other = await req(`/trades/${tradeId}`, {
      method: 'PATCH',
      cookie: bobCookie,
      body: JSON.stringify({ notes: 'Hacked' }),
    });
    assert.equal(other.res.status, 404);

    // Closing without exit fields -> 422
    const invalidClose = await req(`/trades/${tradeId}`, {
      method: 'PATCH',
      cookie: aliceCookie,
      body: JSON.stringify({ outcome: 'LOSS' }),
    });
    assert.equal(invalidClose.res.status, 422);

    // Valid close
    const closed = await req(`/trades/${tradeId}`, {
      method: 'PATCH',
      cookie: aliceCookie,
      body: JSON.stringify({
        outcome: 'WIN',
        exitPrice: '2660.50',
        exitTime: '2026-12-10T10:15:00Z',
        pnl: '100.00',
        riskReward: '2.00',
        notes: 'Closed at 2R',
        duringTradeNotes: null,
        afterTradeNotes: 'Followed plan completely and exited cleanly at 2R target.',
      }),
    });
    assert.equal(closed.res.status, 200);
    assert.equal(closed.body.data.outcome, 'WIN');
    assert.equal(closed.body.data.pnl, '100');
    assert.equal(closed.body.data.notes, 'Closed at 2R');
    assert.equal(closed.body.data.beforeTradeNotes, 'Bullish H4 bias, waiting for Asian low sweep.');
    assert.equal(closed.body.data.duringTradeNotes, null);
    assert.equal(closed.body.data.afterTradeNotes, 'Followed plan completely and exited cleanly at 2R target.');

    // Rejects overly long comment note (> 10,000 chars) -> 400
    const tooLongNote = await req(`/trades/${tradeId}`, {
      method: 'PATCH',
      cookie: aliceCookie,
      body: JSON.stringify({ afterTradeNotes: 'x'.repeat(10001) }),
    });
    assert.equal(tooLongNote.res.status, 400);
  });

  it('deletes a trade for owner, blocks other user', async () => {
    const other = await req(`/trades/${tradeId}`, { method: 'DELETE', cookie: bobCookie });
    assert.equal(other.res.status, 404);

    const del = await req(`/trades/${tradeId}`, { method: 'DELETE', cookie: aliceCookie });
    assert.equal(del.res.status, 204);

    const afterDel = await req(`/trades/${tradeId}`, { cookie: aliceCookie });
    assert.equal(afterDel.res.status, 404);

    // Sanity: Alice still has her second trade.
    const count = await prisma.trade.count({ where: { userId: aliceId } });
    assert.equal(count, 1);
  });
});
