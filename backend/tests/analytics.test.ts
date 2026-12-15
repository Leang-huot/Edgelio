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

const tag = `analytics.${Date.now()}`;
const emailFor = (name: string) => `${tag}.${name}@example.com`;

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let cookie = '';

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

  const reg = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: emailFor('trader'), password: 'Strong-Password-123!' }),
  });
  assert.equal(reg.res.status, 201);
  cookie = reg.cookie;

  // Seed 5 trades: 2 WIN (+200, +100), 1 LOSS (-100), 1 BREAKEVEN (0), 1 OPEN (null)
  const fixtures = [
    { instrument: 'XAUUSD', direction: 'BUY', outcome: 'WIN', pnl: '200.00', riskReward: '2.00', entryTime: '2026-12-01T10:00:00Z', exitTime: '2026-12-01T11:00:00Z' },
    { instrument: 'EURUSD', direction: 'SELL', outcome: 'LOSS', pnl: '-100.00', riskReward: '-1.00', entryTime: '2026-12-01T14:00:00Z', exitTime: '2026-12-01T15:00:00Z' },
    { instrument: 'GBPUSD', direction: 'BUY', outcome: 'WIN', pnl: '100.00', riskReward: '2.00', entryTime: '2026-12-08T09:00:00Z', exitTime: '2026-12-08T10:00:00Z' },
    { instrument: 'XAUUSD', direction: 'BUY', outcome: 'BREAKEVEN', pnl: '0.00', riskReward: '0.00', entryTime: '2026-12-09T09:00:00Z', exitTime: '2026-12-09T10:00:00Z' },
    { instrument: 'BTCUSD', direction: 'BUY', outcome: 'OPEN', entryTime: '2026-12-10T09:00:00Z' },
  ];
  for (const f of fixtures) {
    const r = await req('/trades', { method: 'POST', cookie, body: JSON.stringify(f) });
    assert.equal(r.res.status, 201);
  }
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
});

describe('analytics endpoints', () => {
  it('requires authentication', async () => {
    const r = await req('/analytics/overview');
    assert.equal(r.res.status, 401);
  });

  it('computes overview metrics accurately (excluding OPEN & BREAKEVEN from winRate)', async () => {
    const r = await req('/analytics/overview', { cookie });
    assert.equal(r.res.status, 200);
    assert.equal(r.body.data.totalTrades, 5);
    assert.equal(r.body.data.wins, 2);
    assert.equal(r.body.data.losses, 1);
    assert.equal(r.body.data.breakeven, 1);
    assert.equal(r.body.data.openTrades, 1);
    // 2 / (2 + 1) = 66.67%
    assert.equal(r.body.data.winRate, 66.67);
    assert.equal(r.body.data.netPnl, '200.00');
    // Profit factor: 300 / 100 = 3
    assert.equal(r.body.data.profitFactor, 3);
    assert.equal(r.body.data.currency, 'USD');
  });

  it('groups daily and weekly performance with cumulative P&L', async () => {
    const daily = await req('/analytics/performance?period=day&from=2026-12-01&to=2027-01-01', { cookie });
    assert.equal(daily.res.status, 200);
    assert.equal(daily.body.meta.period, 'day');
    assert.equal(daily.body.meta.weekStartsOn, 'monday');
    assert.equal(daily.body.data.length, 4);
    assert.equal(daily.body.data[0].periodStart, '2026-12-01T00:00:00Z');
    assert.equal(daily.body.data[0].netPnl, '100.00');
    assert.equal(daily.body.data[0].cumulativePnl, '100.00');
    assert.equal(daily.body.data[1].netPnl, '100.00');
    assert.equal(daily.body.data[1].cumulativePnl, '200.00');

    const weekly = await req('/analytics/performance?period=week', { cookie });
    assert.equal(weekly.res.status, 200);
    assert.equal(weekly.body.data.length, 2);
  });

  it('returns null winRate when there are no decided trades', async () => {
    const empty = await req('/analytics/overview?from=2025-01-01&to=2025-02-01', { cookie });
    assert.equal(empty.res.status, 200);
    assert.equal(empty.body.data.totalTrades, 0);
    assert.equal(empty.body.data.winRate, null);
    assert.equal(empty.body.data.netPnl, '0.00');
  });
});
