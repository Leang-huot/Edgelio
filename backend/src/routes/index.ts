import { Router } from 'express';
import { createAccountsRouter } from '../modules/accounts/accounts.routes.js';
import { createAnalyticsRouter } from '../modules/analytics/analytics.routes.js';
import { createAuthRouter } from '../modules/auth/auth.routes.js';
import { createDailyJournalsRouter } from '../modules/daily-journals/daily-journals.routes.js';
import { createImagesRouter } from '../modules/images/images.routes.js';
import { createTradesRouter } from '../modules/trades/trades.routes.js';

export interface RouterOptions {
  authRateLimitMax?: number;
}

// Aggregates module routers under /api/v1.
export function createApiV1Router(options: RouterOptions = {}) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({
      data: { status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() },
      message: 'Request completed',
    });
  });

  router.use('/auth', createAuthRouter({ rateLimitMax: options.authRateLimitMax ?? 20 }));
  router.use('/accounts', createAccountsRouter());
  router.use('/trades', createTradesRouter());
  router.use('/daily-journals', createDailyJournalsRouter());
  router.use('/analytics', createAnalyticsRouter());
  router.use('/images', createImagesRouter({ rateLimitMax: options.authRateLimitMax ? options.authRateLimitMax * 2 : 60 }));

  return router;
}
