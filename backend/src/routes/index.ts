import { Router } from 'express';

// Aggregates module routers under /api/v1.
// Feature modules (auth, users, trades, ...) register their routers here when implemented.
export const apiV1Router = Router();

apiV1Router.get('/health', (_req, res) => {
  res.status(200).json({
    data: { status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() },
    message: 'Request completed',
  });
});
