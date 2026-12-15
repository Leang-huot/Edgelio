import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/app-error.js';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

// CSRF defence for cookie auth, on top of SameSite=Lax: state-changing requests that carry
// an Origin header must come from the allowed front-end origin.
export const originGuard: RequestHandler = (req, _res, next) => {
  if (SAFE.has(req.method)) return next();
  const origin = req.get('origin');
  if (origin && origin !== env.CORS_ORIGIN) {
    return next(new AppError(403, 'FORBIDDEN', 'Origin not allowed'));
  }
  next();
};
