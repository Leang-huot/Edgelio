import { Router, type RequestHandler } from 'express';
import { parseOrThrow } from '../../utils/validate.js';
import { currentUserId, requireAuth } from '../auth/auth.middleware.js';
import { overviewQuerySchema, performanceQuerySchema } from './analytics.schemas.js';
import * as analytics from './analytics.service.js';

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export function createAnalyticsRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get('/overview', wrap(async (req, res) => {
    const query = parseOrThrow(overviewQuerySchema, req.query);
    const data = await analytics.getOverview(currentUserId(req), query);
    res.status(200).json({ data });
  }));

  router.get('/performance', wrap(async (req, res) => {
    const query = parseOrThrow(performanceQuerySchema, req.query);
    const result = await analytics.getPerformance(currentUserId(req), req.user!.timezone, query);
    res.status(200).json(result);
  }));

  return router;
}
