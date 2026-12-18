import { Router, type RequestHandler } from 'express';
import { parseOrThrow } from '../../utils/validate.js';
import { currentUserId, requireAuth } from '../auth/auth.middleware.js';
import {
  createNoTradeDaySchema,
  journalIdParamSchema,
  listDailyJournalsQuerySchema,
  streakQuerySchema,
  updateDailyJournalSchema,
} from './daily-journals.schemas.js';
import * as dailyJournals from './daily-journals.service.js';

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export function createDailyJournalsRouter() {
  const router = Router();
  router.use(requireAuth);

  // GET /api/v1/daily-journals/streak
  router.get(
    '/streak',
    wrap(async (req, res) => {
      const query = parseOrThrow(streakQuerySchema, req.query);
      const data = await dailyJournals.getConsistencyStreak(
        currentUserId(req),
        req.user!.timezone,
        query,
      );
      res.status(200).json({ data });
    }),
  );

  // GET /api/v1/daily-journals?from=YYYY-MM-DD&to=YYYY-MM-DD
  router.get(
    '/',
    wrap(async (req, res) => {
      const query = parseOrThrow(listDailyJournalsQuerySchema, req.query);
      const data = await dailyJournals.listDailyJournals(currentUserId(req), query);
      res.status(200).json({ data });
    }),
  );

  // POST /api/v1/daily-journals/no-trade
  router.post(
    '/no-trade',
    wrap(async (req, res) => {
      const body = parseOrThrow(createNoTradeDaySchema, req.body);
      const created = await dailyJournals.createNoTradeDay(
        currentUserId(req),
        req.user!.timezone,
        body,
      );
      res.status(201).json({ data: created, message: 'No Trade Day recorded' });
    }),
  );

  // PATCH /api/v1/daily-journals/:journalId
  router.patch(
    '/:journalId',
    wrap(async (req, res) => {
      const { journalId } = parseOrThrow(journalIdParamSchema, req.params);
      const body = parseOrThrow(updateDailyJournalSchema, req.body);
      const updated = await dailyJournals.updateDailyJournal(currentUserId(req), journalId, body);
      res.status(200).json({ data: updated, message: 'Daily journal updated' });
    }),
  );

  // DELETE /api/v1/daily-journals/:journalId
  router.delete(
    '/:journalId',
    wrap(async (req, res) => {
      const { journalId } = parseOrThrow(journalIdParamSchema, req.params);
      await dailyJournals.deleteDailyJournal(currentUserId(req), journalId);
      res.status(204).send();
    }),
  );

  return router;
}
