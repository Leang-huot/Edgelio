import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { parseOrThrow } from '../../utils/validate.js';
import { clearSessionCookie, requireAuth, setSessionCookie } from './auth.middleware.js';
import { loginSchema, registerSchema } from './auth.schemas.js';
import * as auth from './auth.service.js';

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export function createAuthRouter(opts: { rateLimitMax: number }) {
  const router = Router();

  // Brute-force protection for credential endpoints (docs/api-documentation.md section 8).
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: opts.rateLimitMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts, try again later', details: [] } });
    },
  });

  router.post('/register', limiter, wrap(async (req, res) => {
    const input = parseOrThrow(registerSchema, req.body);
    const { user, token } = await auth.register(input, req.get('user-agent'));
    setSessionCookie(res, token);
    res.status(201).json({ data: user, message: 'Account created' });
  }));

  router.post('/login', limiter, wrap(async (req, res) => {
    const input = parseOrThrow(loginSchema, req.body);
    const { user, token } = await auth.login(input, req.get('user-agent'));
    setSessionCookie(res, token);
    res.status(200).json({ data: user, message: 'Logged in' });
  }));

  router.post('/logout', requireAuth, wrap(async (req, res) => {
    await auth.logout(req.cookies[auth.SESSION_COOKIE]);
    clearSessionCookie(res);
    res.status(204).end();
  }));

  router.get('/me', requireAuth, (req, res) => {
    res.status(200).json({ data: req.user });
  });

  return router;
}
