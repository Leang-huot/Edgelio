import type { CookieOptions, RequestHandler } from 'express';
import { env } from '../../config/env.js';
import { unauthorized } from '../../utils/app-error.js';
import { resolveSession, SESSION_COOKIE, sessionMaxAgeMs, type PublicUser } from './auth.service.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireAuth from the verified session. The only source of the acting user id. */
      user?: PublicUser;
    }
  }
}

export const cookieOptions = (): CookieOptions => ({
  httpOnly: true,
  sameSite: env.COOKIE_SAME_SITE,
  secure: env.NODE_ENV === 'production' || env.COOKIE_SAME_SITE === 'none',
  path: '/',
});

export const setSessionCookie = (res: Parameters<RequestHandler>[1], token: string) =>
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: sessionMaxAgeMs() });

export const clearSessionCookie = (res: Parameters<RequestHandler>[1]) => res.clearCookie(SESSION_COOKIE, cookieOptions());

/** Rejects with 401 unless the request carries a valid session cookie. */
export const requireAuth: RequestHandler = async (req, res, next) => {
  try {
    const token = req.cookies?.[SESSION_COOKIE];
    const user = typeof token === 'string' && token ? await resolveSession(token) : null;
    if (!user) {
      clearSessionCookie(res);
      return next(unauthorized());
    }
    req.user = user;
    next();
  } catch (e) {
    next(e);
  }
};

/** For handlers behind requireAuth: returns the authenticated user id. */
export function currentUserId(req: Parameters<RequestHandler>[0]): string {
  if (!req.user) throw unauthorized();
  return req.user.id;
}
