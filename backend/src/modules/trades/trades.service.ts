import { Prisma } from '@prisma/client';
import { AppError, notFound } from '../../utils/app-error.js';
import { reconcileTradeWithDailyJournal } from '../daily-journals/daily-journals.service.js';
import * as storage from '../images/storage.js';
import * as repo from './trades.repository.js';
import type { CreateTradeInput, ListTradesQuery, TradeOutcome, UpdateTradeInput } from './trades.schemas.js';

export interface SerializedTradeImage {
  id: string;
  storageKey: string;
  originalFilename: string | null;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  url: string;
}

export interface SerializedTrade {
  id: string;
  accountId: string;
  accountName: string;
  currency: string;
  instrument: string;
  direction: string;
  entryPrice: string | null;
  exitPrice: string | null;
  stopLoss: string | null;
  takeProfit: string | null;
  positionSize: string | null;
  outcome: string;
  pnl: string | null;
  riskReward: string | null;
  entryTime: string;
  exitTime: string | null;
  tradingSession: string | null;
  strategy: string | null;
  notes: string | null;
  beforeTradeNotes: string | null;
  duringTradeNotes: string | null;
  afterTradeNotes: string | null;
  createdAt: string;
  updatedAt: string;
  images?: SerializedTradeImage[];
}

const dec = (v: Prisma.Decimal | null): string | null => (v === null ? null : v.toFixed());
const toDecimalOrNull = (v: string | null | undefined): Prisma.Decimal | null | undefined => {
  if (v === undefined) return undefined;
  return v === null ? null : new Prisma.Decimal(v);
};

export function serializeTrade(t: repo.TradeWithAccount | repo.TradeWithDetail): SerializedTrade {
  const base: SerializedTrade = {
    id: t.id,
    accountId: t.accountId,
    accountName: t.account.name,
    currency: t.account.currency,
    instrument: t.instrument,
    direction: t.direction,
    entryPrice: dec(t.entryPrice),
    exitPrice: dec(t.exitPrice),
    stopLoss: dec(t.stopLoss),
    takeProfit: dec(t.takeProfit),
    positionSize: dec(t.positionSize),
    outcome: t.outcome,
    pnl: dec(t.pnl),
    riskReward: dec(t.riskReward),
    entryTime: t.entryTime.toISOString(),
    exitTime: t.exitTime ? t.exitTime.toISOString() : null,
    tradingSession: t.tradingSession,
    strategy: t.strategy,
    notes: t.notes,
    beforeTradeNotes: t.beforeTradeNotes,
    duringTradeNotes: t.duringTradeNotes,
    afterTradeNotes: t.afterTradeNotes,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };

  if ('images' in t) {
    base.images = t.images.map((img) => ({
      id: img.id,
      storageKey: img.storageKey,
      originalFilename: img.originalFilename,
      mimeType: img.mimeType,
      fileSize: Number(img.fileSize),
      createdAt: img.createdAt.toISOString(),
      url: `/api/v1/images/${img.id}/file`,
    }));
  }

  return base;
}

/** Resolves signed view URLs for a trade's images (uses Supabase signed URLs when configured). */
export async function serializeTradeWithUrls(t: repo.TradeWithDetail): Promise<SerializedTrade> {
  const base = serializeTrade(t);
  if (t.images.length > 0) {
    base.images = await Promise.all(
      t.images.map(async (img) => ({
        id: img.id,
        storageKey: img.storageKey,
        originalFilename: img.originalFilename,
        mimeType: img.mimeType,
        fileSize: Number(img.fileSize),
        createdAt: img.createdAt.toISOString(),
        url: await storage.getSignedViewUrl(img.id, img.storageKey),
      })),
    );
  }
  return base;
}

function assertTradeBusinessRules(state: {
  outcome: string;
  entryTime: Date;
  exitTime: Date | null;
  pnl: Prisma.Decimal | string | null;
}) {
  const details: Array<{ field: string; message: string }> = [];

  if (state.exitTime && state.exitTime.getTime() < state.entryTime.getTime()) {
    details.push({ field: 'exitTime', message: 'exitTime cannot be earlier than entryTime' });
  }

  if (state.outcome !== 'OPEN') {
    if (state.exitTime === null) details.push({ field: 'exitTime', message: 'exitTime is required for closed trades' });
    if (state.pnl === null) details.push({ field: 'pnl', message: 'pnl is required for closed trades' });
  }

  if (details.length > 0) {
    throw new AppError(422, 'BUSINESS_RULE_VIOLATION', 'Trade violates business rules', details);
  }
}

export async function listTrades(userId: string, query: ListTradesQuery) {
  if (query.from && query.to && query.to.getTime() <= query.from.getTime()) {
    throw new AppError(400, 'VALIDATION_ERROR', 'The request contains invalid fields', [
      { field: 'to', message: 'to must be later than from' },
    ]);
  }
  if (query.accountId) {
    const account = await repo.findAccountForUser(userId, query.accountId);
    if (!account) throw notFound('Trading account');
  }
  const { items, total } = await repo.listUserTrades(userId, query);
  return {
    data: items.map(serializeTrade),
    meta: { page: query.page, limit: query.limit, total },
  };
}

export async function getTrade(userId: string, tradeId: string): Promise<SerializedTrade> {
  const trade = await repo.findUserTradeById(userId, tradeId);
  if (!trade) throw notFound('Trade');
  return serializeTrade(trade);
}

export async function createTrade(
  userId: string,
  input: CreateTradeInput,
  userTimezone?: string,
): Promise<SerializedTrade> {
  assertTradeBusinessRules({
    outcome: input.outcome,
    entryTime: input.entryTime,
    exitTime: input.exitTime ?? null,
    pnl: input.pnl ?? null,
  });

  const account = await repo.findAccountForUser(userId, input.accountId);
  if (!account) {
    throw input.accountId
      ? notFound('Trading account')
      : new AppError(422, 'NO_TRADING_ACCOUNT', 'User has no trading account configured');
  }

  const created = await repo.createUserTrade(userId, {
    accountId: account.id,
    instrument: input.instrument,
    direction: input.direction,
    entryPrice: toDecimalOrNull(input.entryPrice) ?? null,
    exitPrice: toDecimalOrNull(input.exitPrice) ?? null,
    stopLoss: toDecimalOrNull(input.stopLoss) ?? null,
    takeProfit: toDecimalOrNull(input.takeProfit) ?? null,
    positionSize: toDecimalOrNull(input.positionSize) ?? null,
    outcome: input.outcome,
    pnl: toDecimalOrNull(input.pnl) ?? null,
    riskReward: toDecimalOrNull(input.riskReward) ?? null,
    entryTime: input.entryTime,
    exitTime: input.exitTime ?? null,
    tradingSession: input.tradingSession ?? null,
    strategy: input.strategy ?? null,
    notes: input.notes ?? null,
    beforeTradeNotes: input.beforeTradeNotes ?? null,
    duringTradeNotes: input.duringTradeNotes ?? null,
    afterTradeNotes: input.afterTradeNotes ?? null,
  });

  await reconcileTradeWithDailyJournal(userId, created.entryTime, userTimezone);

  return serializeTrade(created);
}

export async function updateTrade(
  userId: string,
  existing: repo.TradeWithDetail,
  input: UpdateTradeInput,
  userTimezone?: string,
): Promise<SerializedTrade> {
  if (input.accountId !== undefined && input.accountId !== existing.accountId) {
    const account = await repo.findAccountForUser(userId, input.accountId);
    if (!account) throw notFound('Trading account');
  }

  const nextOutcome: TradeOutcome = (input.outcome ?? existing.outcome) as TradeOutcome;
  const nextEntryTime = input.entryTime ?? existing.entryTime;
  const nextExitTime = input.exitTime !== undefined ? input.exitTime : existing.exitTime;
  const nextPnl = input.pnl !== undefined ? input.pnl : existing.pnl;

  assertTradeBusinessRules({
    outcome: nextOutcome,
    entryTime: nextEntryTime,
    exitTime: nextExitTime,
    pnl: nextPnl,
  });

  const updated = await repo.updateUserTrade(userId, existing.id, {
    ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
    ...(input.instrument !== undefined ? { instrument: input.instrument } : {}),
    ...(input.direction !== undefined ? { direction: input.direction } : {}),
    ...(input.entryPrice !== undefined ? { entryPrice: toDecimalOrNull(input.entryPrice) } : {}),
    ...(input.exitPrice !== undefined ? { exitPrice: toDecimalOrNull(input.exitPrice) } : {}),
    ...(input.stopLoss !== undefined ? { stopLoss: toDecimalOrNull(input.stopLoss) } : {}),
    ...(input.takeProfit !== undefined ? { takeProfit: toDecimalOrNull(input.takeProfit) } : {}),
    ...(input.positionSize !== undefined ? { positionSize: toDecimalOrNull(input.positionSize) } : {}),
    ...(input.outcome !== undefined ? { outcome: input.outcome } : {}),
    ...(input.pnl !== undefined ? { pnl: toDecimalOrNull(input.pnl) } : {}),
    ...(input.riskReward !== undefined ? { riskReward: toDecimalOrNull(input.riskReward) } : {}),
    ...(input.entryTime !== undefined ? { entryTime: input.entryTime } : {}),
    ...(input.exitTime !== undefined ? { exitTime: input.exitTime } : {}),
    ...(input.tradingSession !== undefined ? { tradingSession: input.tradingSession } : {}),
    ...(input.strategy !== undefined ? { strategy: input.strategy } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...(input.beforeTradeNotes !== undefined ? { beforeTradeNotes: input.beforeTradeNotes } : {}),
    ...(input.duringTradeNotes !== undefined ? { duringTradeNotes: input.duringTradeNotes } : {}),
    ...(input.afterTradeNotes !== undefined ? { afterTradeNotes: input.afterTradeNotes } : {}),
  });

  if (!updated) throw notFound('Trade');
  if (input.entryTime !== undefined) {
    await reconcileTradeWithDailyJournal(userId, updated.entryTime, userTimezone);
  }
  return serializeTradeWithUrls(updated);
}

export async function deleteTrade(userId: string, tradeId: string): Promise<void> {
  const existing = await repo.findUserTradeById(userId, tradeId);
  if (!existing) throw notFound('Trade');

  // Coordinate deletion of associated image objects in storage.
  if (existing.images.length > 0) {
    await Promise.all(existing.images.map((img) => storage.deleteObject(img.storageKey)));
  }

  const deleted = await repo.deleteUserTrade(userId, tradeId);
  if (!deleted) throw notFound('Trade');
}
