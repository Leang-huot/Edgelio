import 'dotenv/config';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, describe, it } from 'node:test';

// Point Prisma at the dedicated test database before importing app/prisma.
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !/_test(\?|$)/.test(testUrl)) {
  throw new Error('TEST_DATABASE_URL must be set and point to a *_test database');
}
process.env.DATABASE_URL = testUrl;

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/config/prisma.js');

const tag = `auth.${Date.now()}`;
const emailFor = (name: string) => `${tag}.${name}@example.com`;

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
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
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
});

describe('auth endpoints', () => {
  it('registers a user, normalizes email lowercase, creates default account, and sets HttpOnly cookie', async () => {
    const mixed = emailFor('RegisterMixed').toUpperCase();
    const { res, body, cookie } = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: `  ${mixed}  `, password: 'Strong-Password-123!', displayName: 'Trader One' }),
    });

    assert.equal(res.status, 201);
    assert.equal(body.data.email, mixed.toLowerCase());
    assert.equal(body.data.displayName, 'Trader One');
    assert.equal(body.data.timezone, 'UTC');
    assert.equal(body.data.passwordHash, undefined);

    const setCookie = res.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /edgelio_sid=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.ok(cookie.startsWith('edgelio_sid='));

    // Default trading account was created atomically.
    const accounts = await prisma.tradingAccount.findMany({ where: { userId: body.data.id } });
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0]!.currency, 'USD');

    // Cookie authenticates /auth/me.
    const me = await req('/auth/me', { cookie });
    assert.equal(me.res.status, 200);
    assert.equal(me.body.data.id, body.data.id);
    assert.equal(me.body.data.email, mixed.toLowerCase());
  });

  it('rejects duplicate email case-insensitively with 409', async () => {
    const email = emailFor('dup');
    const first = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'Strong-Password-123!' }),
    });
    assert.equal(first.res.status, 201);

    const second = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: email.toUpperCase(), password: 'Another-Password-123!' }),
    });
    assert.equal(second.res.status, 409);
    assert.equal(second.body.error.code, 'EMAIL_TAKEN');
  });

  it('rejects weak password or invalid email with 400', async () => {
    const badPw = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: emailFor('weak'), password: 'short' }),
    });
    assert.equal(badPw.res.status, 400);
    assert.equal(badPw.body.error.code, 'VALIDATION_ERROR');

    const badEmail = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email: 'not-an-email', password: 'Strong-Password-123!' }),
    });
    assert.equal(badEmail.res.status, 400);
  });

  it('logs in with normalized email, rejects wrong credentials with generic 401', async () => {
    const email = emailFor('login');
    await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'Correct-Password-99!' }),
    });

    const ok = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.toUpperCase(), password: 'Correct-Password-99!' }),
    });
    assert.equal(ok.res.status, 200);
    assert.equal(ok.body.data.email, email);
    assert.ok(ok.cookie.startsWith('edgelio_sid='));

    const wrongPw = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'Wrong-Password-99!' }),
    });
    assert.equal(wrongPw.res.status, 401);
    assert.equal(wrongPw.body.error.code, 'INVALID_CREDENTIALS');

    const unknownUser = await req('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: emailFor('ghost'), password: 'Wrong-Password-99!' }),
    });
    assert.equal(unknownUser.res.status, 401);
    assert.equal(unknownUser.body.error.message, wrongPw.body.error.message);
  });

  it('logs out, invalidates the session in DB, and blocks subsequent /auth/me', async () => {
    const email = emailFor('logout');
    const reg = await req('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'Strong-Password-123!' }),
    });
    assert.equal(reg.res.status, 201);

    const out = await req('/auth/logout', { method: 'POST', cookie: reg.cookie });
    assert.equal(out.res.status, 204);

    const meAfter = await req('/auth/me', { cookie: reg.cookie });
    assert.equal(meAfter.res.status, 401);
  });

  it('returns 401 for /auth/me without cookie or with bogus cookie', async () => {
    const noCookie = await req('/auth/me');
    assert.equal(noCookie.res.status, 401);

    const bogus = await req('/auth/me', { cookie: 'edgelio_sid=not-a-real-token' });
    assert.equal(bogus.res.status, 401);
  });

  it('rejects state-changing requests from disallowed Origin header (CSRF guard)', async () => {
    const blocked = await req('/auth/login', {
      method: 'POST',
      headers: { origin: 'https://evil.example' },
      body: JSON.stringify({ email: emailFor('csrf'), password: 'Strong-Password-123!' }),
    });
    assert.equal(blocked.res.status, 403);
    assert.equal(blocked.body.error.code, 'FORBIDDEN');
  });
});
