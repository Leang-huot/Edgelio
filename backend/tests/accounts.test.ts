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

const tag = `accounts.${Date.now()}`;
const emailFor = (name: string) => `${tag}.${name}@example.com`;

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let aliceCookie = '';
let bobCookie = '';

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

  const b = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: emailFor('bob'), password: 'Strong-Password-123!' }),
  });
  assert.equal(b.res.status, 201);
  bobCookie = b.cookie;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
});

describe('trading accounts CRUD, isolation, and guardrails', () => {
  let mainAccountId = '';
  let propAccountId = '';
  let propTradeId = '';

  it('rejects unauthenticated access to /accounts', async () => {
    const r = await req('/accounts');
    assert.equal(r.res.status, 401);
  });

  it('lists the default Main Account created at registration', async () => {
    const r = await req('/accounts', { cookie: aliceCookie });
    assert.equal(r.res.status, 200);
    assert.equal(r.body.data.length, 1);
    assert.equal(r.body.data[0].name, 'Main Account');
    assert.equal(r.body.data[0].currency, 'USD');
    assert.equal(r.body.data[0].tradeCount, 0);
    mainAccountId = r.body.data[0].id;
  });

  it('blocks deleting the user last remaining account (422)', async () => {
    const r = await req(`/accounts/${mainAccountId}`, {
      method: 'DELETE',
      cookie: aliceCookie,
    });
    assert.equal(r.res.status, 422);
    assert.equal(r.body.error.code, 'CANNOT_DELETE_LAST_ACCOUNT');
  });

  it('creates a second account with customizable nickname, broker, and currency', async () => {
    const r = await req('/accounts', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        name: 'FTMO 100k',
        broker: 'FTMO',
        currency: 'eur',
      }),
    });
    assert.equal(r.res.status, 201);
    assert.equal(r.body.data.name, 'FTMO 100k');
    assert.equal(r.body.data.broker, 'FTMO');
    assert.equal(r.body.data.currency, 'EUR');
    assert.equal(r.body.data.tradeCount, 0);
    propAccountId = r.body.data.id;
  });

  it('rejects duplicate nickname for the same user (409) but allows it for another user', async () => {
    const dup = await req('/accounts', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({ name: 'FTMO 100k' }),
    });
    assert.equal(dup.res.status, 409);
    assert.equal(dup.body.error.code, 'ACCOUNT_NAME_TAKEN');

    const bobAcc = await req('/accounts', {
      method: 'POST',
      cookie: bobCookie,
      body: JSON.stringify({ name: 'FTMO 100k' }),
    });
    assert.equal(bobAcc.res.status, 201);
  });

  it('renames and updates an account', async () => {
    const r = await req(`/accounts/${propAccountId}`, {
      method: 'PATCH',
      cookie: aliceCookie,
      body: JSON.stringify({ name: 'FTMO Funded', broker: 'FTMO EU' }),
    });
    assert.equal(r.res.status, 200);
    assert.equal(r.body.data.name, 'FTMO Funded');
    assert.equal(r.body.data.broker, 'FTMO EU');
    assert.equal(r.body.data.currency, 'EUR');
  });

  it('enforces strict user ownership on accounts, trades, and analytics', async () => {
    const getOther = await req(`/accounts/${propAccountId}`, { cookie: bobCookie });
    assert.equal(getOther.res.status, 404);

    const patchOther = await req(`/accounts/${propAccountId}`, {
      method: 'PATCH',
      cookie: bobCookie,
      body: JSON.stringify({ name: 'Hacked' }),
    });
    assert.equal(patchOther.res.status, 404);

    const delOther = await req(`/accounts/${propAccountId}`, {
      method: 'DELETE',
      cookie: bobCookie,
    });
    assert.equal(delOther.res.status, 404);

    const tradesOther = await req(`/trades?accountId=${propAccountId}`, { cookie: bobCookie });
    assert.equal(tradesOther.res.status, 404);

    const analyticsOther = await req(`/analytics/overview?accountId=${propAccountId}`, {
      cookie: bobCookie,
    });
    assert.equal(analyticsOther.res.status, 404);

    const perfOther = await req(`/analytics/performance?accountId=${propAccountId}`, {
      cookie: bobCookie,
    });
    assert.equal(perfOther.res.status, 404);
  });

  it('keeps trade history and analytics independent per account', async () => {
    const t1 = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        accountId: mainAccountId,
        instrument: 'XAUUSD',
        direction: 'BUY',
        outcome: 'WIN',
        pnl: '300.00',
        entryTime: '2026-12-01T10:00:00Z',
        exitTime: '2026-12-01T11:00:00Z',
      }),
    });
    assert.equal(t1.res.status, 201);
    assert.equal(t1.body.data.accountId, mainAccountId);
    assert.equal(t1.body.data.accountName, 'Main Account');
    assert.equal(t1.body.data.currency, 'USD');

    const t2 = await req('/trades', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        accountId: propAccountId,
        instrument: 'EURUSD',
        direction: 'SELL',
        outcome: 'LOSS',
        pnl: '-120.00',
        entryTime: '2026-12-02T10:00:00Z',
        exitTime: '2026-12-02T11:00:00Z',
      }),
    });
    assert.equal(t2.res.status, 201);
    assert.equal(t2.body.data.accountId, propAccountId);
    assert.equal(t2.body.data.accountName, 'FTMO Funded');
    assert.equal(t2.body.data.currency, 'EUR');
    propTradeId = t2.body.data.id;

    const mainTrades = await req(`/trades?accountId=${mainAccountId}`, { cookie: aliceCookie });
    assert.equal(mainTrades.res.status, 200);
    assert.equal(mainTrades.body.data.length, 1);
    assert.equal(mainTrades.body.data[0].instrument, 'XAUUSD');

    const propTrades = await req(`/trades?accountId=${propAccountId}`, { cookie: aliceCookie });
    assert.equal(propTrades.res.status, 200);
    assert.equal(propTrades.body.data.length, 1);
    assert.equal(propTrades.body.data[0].instrument, 'EURUSD');

    const mainOv = await req(`/analytics/overview?accountId=${mainAccountId}`, {
      cookie: aliceCookie,
    });
    assert.equal(mainOv.res.status, 200);
    assert.equal(mainOv.body.data.netPnl, '300.00');
    assert.equal(mainOv.body.data.winRate, 100);
    assert.equal(mainOv.body.data.currency, 'USD');

    const propOv = await req(`/analytics/overview?accountId=${propAccountId}`, {
      cookie: aliceCookie,
    });
    assert.equal(propOv.res.status, 200);
    assert.equal(propOv.body.data.netPnl, '-120.00');
    assert.equal(propOv.body.data.winRate, 0);
    assert.equal(propOv.body.data.currency, 'EUR');
  });

  it('blocks deleting an account that still has trades (409) and allows deletion once empty', async () => {
    const blocked = await req(`/accounts/${propAccountId}`, {
      method: 'DELETE',
      cookie: aliceCookie,
    });
    assert.equal(blocked.res.status, 409);
    assert.equal(blocked.body.error.code, 'ACCOUNT_HAS_TRADES');

    const delTrade = await req(`/trades/${propTradeId}`, {
      method: 'DELETE',
      cookie: aliceCookie,
    });
    assert.equal(delTrade.res.status, 204);

    const deleted = await req(`/accounts/${propAccountId}`, {
      method: 'DELETE',
      cookie: aliceCookie,
    });
    assert.equal(deleted.res.status, 204);

    const list = await req('/accounts', { cookie: aliceCookie });
    assert.equal(list.res.status, 200);
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.data[0].id, mainAccountId);
  });
});
