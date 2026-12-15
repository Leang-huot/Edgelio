import { createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/app-error.js';
import { DUMMY_HASH_PROMISE, hashPassword, verifyPassword } from '../../utils/password.js';

export const SESSION_COOKIE = 'edgelio_sid';
export const sessionMaxAgeMs = () => env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;

export interface PublicUser {
  id: string;
  email: string;
  displayName: string | null;
  timezone: string;
}

const toPublic = (u: { id: string; email: string; displayName: string | null; timezone: string }): PublicUser => ({
  id: u.id,
  email: u.email,
  displayName: u.displayName,
  timezone: u.timezone,
});

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Creates a session and returns the raw token (only ever sent in the cookie; the DB keeps its hash). */
export async function createSession(userId: string, userAgent?: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + sessionMaxAgeMs()),
      userAgent: userAgent?.slice(0, 255),
    },
  });
  // Opportunistic cleanup of this user's expired sessions.
  await prisma.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } });
  return token;
}

export async function register(input: { email: string; password: string; displayName?: string }, userAgent?: string) {
  const passwordHash = await hashPassword(input.password);
  try {
    // User and their default trading account are created atomically (trades need an account).
    const user = await prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        displayName: input.displayName ?? null,
        accounts: { create: { name: 'Main Account', currency: 'USD' } },
      },
    });
    return { user: toPublic(user), token: await createSession(user.id, userAgent) };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
    }
    throw e;
  }
}

export async function login(input: { email: string; password: string }, userAgent?: string) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  // Always run a hash comparison so timing does not reveal whether the email exists.
  const ok = await verifyPassword(input.password, user ? user.passwordHash : await DUMMY_HASH_PROMISE);
  if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  return { user: toPublic(user), token: await createSession(user.id, userAgent) };
}

export async function logout(token: string) {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** Resolves a raw cookie token to its user, or null if missing/expired. */
export async function resolveSession(token: string): Promise<PublicUser | null> {
  const session = await prisma.session.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  if (Date.now() - session.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
    await prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  }
  return toPublic(session.user);
}
