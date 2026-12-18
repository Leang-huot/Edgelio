import { Router, type RequestHandler } from 'express';
import { notFound } from '../../utils/app-error.js';
import { parseOrThrow } from '../../utils/validate.js';
import { currentUserId, requireAuth } from '../auth/auth.middleware.js';
import * as repo from './trades.repository.js';
import {
  createTradeSchema,
  listTradesQuerySchema,
  tradeIdParamSchema,
  updateTradeSchema,
} from './trades.schemas.js';
import * as trades from './trades.service.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireTradeOwnership after verifying the trade belongs to req.user. */
      trade?: repo.TradeWithDetail;
    }
  }
}

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

/**
 * Ownership middleware for /trades/:tradeId routes.
 * Validates the UUID parameter and verifies the trade belongs to the authenticated user.
 * Returns 404 both when the trade does not exist and when it belongs to another user.
 */
export const requireTradeOwnership: RequestHandler = wrap(async (req, _res, next) => {
  const { tradeId } = parseOrThrow(tradeIdParamSchema, req.params);
  const trade = await repo.findUserTradeById(currentUserId(req), tradeId);
  if (!trade) throw notFound('Trade');
  req.trade = trade;
  next();
});

export function createTradesRouter() {
  const router = Router();

  // Every trade endpoint requires an authenticated user.
  router.use(requireAuth);

  router.get('/', wrap(async (req, res) => {
    const query = parseOrThrow(listTradesQuerySchema, req.query);
    const result = await trades.listTrades(currentUserId(req), query);
    res.status(200).json(result);
  }));

  router.post('/', wrap(async (req, res) => {
    const input = parseOrThrow(createTradeSchema, req.body);
    const created = await trades.createTrade(currentUserId(req), input, req.user?.timezone);
    res.status(201).json({ data: created, message: 'Trade created' });
  }));

  router.get('/:tradeId', requireTradeOwnership, wrap(async (req, res) => {
    const data = await trades.serializeTradeWithUrls(req.trade!);
    res.status(200).json({ data });
  }));

  router.patch('/:tradeId', requireTradeOwnership, wrap(async (req, res) => {
    const input = parseOrThrow(updateTradeSchema, req.body);
    const updated = await trades.updateTrade(currentUserId(req), req.trade!, input, req.user?.timezone);
    res.status(200).json({ data: updated, message: 'Trade updated' });
  }));

  router.delete('/:tradeId', requireTradeOwnership, wrap(async (req, res) => {
    await trades.deleteTrade(currentUserId(req), req.trade!.id);
    res.status(204).end();
  }));

  return router;
}
