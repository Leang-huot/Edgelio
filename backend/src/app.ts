import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { originGuard } from './middleware/origin-guard.js';
import { createApiV1Router } from './routes/index.js';

export interface AppOptions {
  /** Override auth rate-limit max attempts per 15-minute window (useful in tests). */
  authRateLimitMax?: number;
}

export function createApp(options: AppOptions = {}) {
  const app = express();

  if (env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
  app.use(cookieParser());
  app.use(originGuard);
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/v1', createApiV1Router({ authRateLimitMax: options.authRateLimitMax }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
