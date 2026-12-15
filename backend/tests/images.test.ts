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
const storage = await import('../src/modules/images/storage.js');

const tag = `images.${Date.now()}`;
const emailFor = (name: string) => `${tag}.${name}@example.com`;

// Minimal valid 1x1 PNG bytes
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

let origin = '';
let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let aliceCookie = '';
let bobCookie = '';
let aliceTradeId = '';

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  return raw ? (raw.split(';')[0] ?? '') : '';
}

async function req(path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.body && typeof init.body === 'string' && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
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
      origin = `http://127.0.0.1:${addr.port}`;
      baseUrl = `${origin}/api/v1`;
      resolve();
    });
  });

  const a = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: emailFor('alice'), password: 'Strong-Password-123!' }),
  });
  aliceCookie = a.cookie;

  const b = await req('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email: emailFor('bob'), password: 'Strong-Password-123!' }),
  });
  bobCookie = b.cookie;

  const trade = await req('/trades', {
    method: 'POST',
    cookie: aliceCookie,
    body: JSON.stringify({
      instrument: 'XAUUSD',
      direction: 'BUY',
      outcome: 'OPEN',
      entryTime: '2026-12-15T10:00:00Z',
    }),
  });
  assert.equal(trade.res.status, 201);
  aliceTradeId = trade.body.data.id;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  await prisma.user.deleteMany({ where: { email: { startsWith: tag } } });
  await prisma.$disconnect();
});

describe('images upload, ownership, and cleanup', () => {
  let imageId = '';
  let storageKey = '';

  it('rejects unsupported media type (415) and oversized upload (413)', async () => {
    const badType = await req('/images/upload-url', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        tradeId: aliceTradeId,
        filename: 'script.svg',
        contentType: 'image/svg+xml',
        fileSize: 100,
      }),
    });
    assert.equal(badType.res.status, 415);

    const tooBig = await req('/images/upload-url', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        tradeId: aliceTradeId,
        filename: 'huge.png',
        contentType: 'image/png',
        fileSize: 10 * 1024 * 1024,
      }),
    });
    assert.equal(tooBig.res.status, 413);
  });

  it('blocks uploading to another user trade (404)', async () => {
    const other = await req('/images/upload-url', {
      method: 'POST',
      cookie: bobCookie,
      body: JSON.stringify({
        tradeId: aliceTradeId,
        filename: 'hack.png',
        contentType: 'image/png',
        fileSize: TINY_PNG.length,
      }),
    });
    assert.equal(other.res.status, 404);
  });

  it('runs full upload-url -> PUT -> confirm -> view -> delete flow with ownership checks', async () => {
    // 1. Request upload URL
    const sign = await req('/images/upload-url', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        tradeId: aliceTradeId,
        filename: 'xauusd-entry.png',
        contentType: 'image/png',
        fileSize: TINY_PNG.length,
      }),
    });
    assert.equal(sign.res.status, 200);
    storageKey = sign.body.data.storageKey;
    const uploadUrl: string = sign.body.data.uploadUrl;
    assert.ok(storageKey.includes(aliceTradeId));

    // 2. Upload bytes to signed URL
    const fullUploadUrl = uploadUrl.startsWith('/') ? `${origin}${uploadUrl}` : uploadUrl;
    const put = await fetch(fullUploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/png' },
      body: TINY_PNG,
    });
    assert.equal(put.status, 200);

    // 3. Confirm metadata
    const confirm = await req('/images/confirm', {
      method: 'POST',
      cookie: aliceCookie,
      body: JSON.stringify({
        tradeId: aliceTradeId,
        storageKey,
        filename: 'xauusd-entry.png',
        contentType: 'image/png',
        fileSize: TINY_PNG.length,
      }),
    });
    assert.equal(confirm.res.status, 201);
    imageId = confirm.body.data.id;
    assert.ok(confirm.body.data.url);

    // 4. Trade detail includes image with URL
    const detail = await req(`/trades/${aliceTradeId}`, { cookie: aliceCookie });
    assert.equal(detail.res.status, 200);
    assert.equal(detail.body.data.images.length, 1);
    assert.equal(detail.body.data.images[0].id, imageId);

    // 5. Owner can fetch file; Bob gets 404
    const fileOk = await fetch(`${baseUrl}/images/${imageId}/file`, { headers: { cookie: aliceCookie } });
    assert.equal(fileOk.status, 200);
    assert.equal(fileOk.headers.get('content-type'), 'image/png');

    const fileBob = await fetch(`${baseUrl}/images/${imageId}/file`, { headers: { cookie: bobCookie } });
    assert.equal(fileBob.status, 404);

    // 6. Bob cannot delete; Alice can delete and object is removed from storage
    const delBob = await req(`/images/${imageId}`, { method: 'DELETE', cookie: bobCookie });
    assert.equal(delBob.res.status, 404);

    const delAlice = await req(`/images/${imageId}`, { method: 'DELETE', cookie: aliceCookie });
    assert.equal(delAlice.res.status, 204);

    const existsAfter = await storage.verifyObjectExists(storageKey);
    assert.equal(existsAfter.exists, false);
  });
});
