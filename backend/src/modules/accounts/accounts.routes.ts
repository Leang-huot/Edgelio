import { Router, type RequestHandler } from 'express';
import { notFound } from '../../utils/app-error.js';
import { parseOrThrow } from '../../utils/validate.js';
import { currentUserId, requireAuth } from '../auth/auth.middleware.js';
import * as repo from './accounts.repository.js';
import {
  accountIdParamSchema,
  createAccountSchema,
  updateAccountSchema,
} from './accounts.schemas.js';
import * as accounts from './accounts.service.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by requireAccountOwnership after verifying the account belongs to req.user. */
      tradingAccount?: repo.AccountWithCount;
    }
  }
}

const wrap = (fn: RequestHandler): RequestHandler => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

export const requireAccountOwnership: RequestHandler = wrap(async (req, _res, next) => {
  const { accountId } = parseOrThrow(accountIdParamSchema, req.params);
  const account = await repo.findUserAccountById(currentUserId(req), accountId);
  if (!account) throw notFound('Trading account');
  req.tradingAccount = account;
  next();
});

export function createAccountsRouter() {
  const router = Router();
  router.use(requireAuth);

  router.get('/', wrap(async (req, res) => {
    const data = await accounts.listAccounts(currentUserId(req));
    res.status(200).json({ data });
  }));

  router.post('/', wrap(async (req, res) => {
    const input = parseOrThrow(createAccountSchema, req.body);
    const created = await accounts.createAccount(currentUserId(req), input);
    res.status(201).json({ data: created, message: 'Trading account created' });
  }));

  router.get('/:accountId', requireAccountOwnership, (req, res) => {
    res.status(200).json({ data: accounts.serializeAccount(req.tradingAccount!) });
  });

  router.patch('/:accountId', requireAccountOwnership, wrap(async (req, res) => {
    const input = parseOrThrow(updateAccountSchema, req.body);
    const updated = await accounts.updateAccount(currentUserId(req), req.tradingAccount!, input);
    res.status(200).json({ data: updated, message: 'Trading account updated' });
  }));

  router.delete('/:accountId', requireAccountOwnership, wrap(async (req, res) => {
    await accounts.deleteAccount(currentUserId(req), req.tradingAccount!);
    res.status(204).end();
  }));

  return router;
}
