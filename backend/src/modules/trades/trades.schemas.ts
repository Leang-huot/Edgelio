import { z } from 'zod';

export const DIRECTIONS = ['BUY', 'SELL'] as const;
export const OUTCOMES = ['OPEN', 'WIN', 'LOSS', 'BREAKEVEN'] as const;
export const SORT_OPTIONS = [
  'entryTime:desc',
  'entryTime:asc',
  'pnl:desc',
  'pnl:asc',
  'createdAt:desc',
  'createdAt:asc',
  'instrument:asc',
  'instrument:desc',
] as const;

export type TradeDirection = (typeof DIRECTIONS)[number];
export type TradeOutcome = (typeof OUTCOMES)[number];
export type TradeSort = (typeof SORT_OPTIONS)[number];

const DECIMAL_20_8_RE = /^-?\d{1,12}(\.\d{1,8})?$/;
const DECIMAL_12_4_RE = /^-?\d{1,8}(\.\d{1,4})?$/;

function decimalString(regex: RegExp, label: string, opts?: { positive?: boolean }) {
  return z
    .union([z.string(), z.number().finite()])
    .transform((v) => (typeof v === 'number' ? String(v) : v.trim()))
    .refine((v) => regex.test(v), { message: `${label} must be a valid decimal number` })
    .refine((v) => !opts?.positive || Number(v) > 0, { message: `${label} must be greater than 0` });
}

const isoDate = (label: string) =>
  z
    .string()
    .datetime({ offset: true, message: `${label} must be a valid ISO-8601 datetime` })
    .transform((s) => new Date(s));

const positivePrice = (label: string) => decimalString(DECIMAL_20_8_RE, label, { positive: true });
const signedDecimal = (label: string) => decimalString(DECIMAL_20_8_RE, label);
const riskRewardDecimal = decimalString(DECIMAL_12_4_RE, 'riskReward');
const tradeNoteField = z.string().max(10000).nullable().optional();

export const tradeIdParamSchema = z.object({
  tradeId: z.string().uuid('tradeId must be a valid UUID'),
});

export const createTradeSchema = z
  .object({
    accountId: z.string().uuid('accountId must be a valid UUID').optional(),
    instrument: z.string().trim().min(1, 'instrument is required').max(32),
    direction: z.enum(DIRECTIONS),
    entryPrice: positivePrice('entryPrice').nullable().optional(),
    exitPrice: positivePrice('exitPrice').nullable().optional(),
    stopLoss: positivePrice('stopLoss').nullable().optional(),
    takeProfit: positivePrice('takeProfit').nullable().optional(),
    positionSize: positivePrice('positionSize').nullable().optional(),
    outcome: z.enum(OUTCOMES).default('OPEN'),
    pnl: signedDecimal('pnl').nullable().optional(),
    riskReward: riskRewardDecimal.nullable().optional(),
    entryTime: isoDate('entryTime'),
    exitTime: isoDate('exitTime').nullable().optional(),
    tradingSession: z.string().trim().min(1).max(32).nullable().optional(),
    strategy: z.string().trim().min(1).max(100).nullable().optional(),
    notes: tradeNoteField,
    beforeTradeNotes: tradeNoteField,
    duringTradeNotes: tradeNoteField,
    afterTradeNotes: tradeNoteField,
  })
  .strict();

export const updateTradeSchema = z
  .object({
    accountId: z.string().uuid('accountId must be a valid UUID').optional(),
    instrument: z.string().trim().min(1).max(32).optional(),
    direction: z.enum(DIRECTIONS).optional(),
    entryPrice: positivePrice('entryPrice').nullable().optional(),
    exitPrice: positivePrice('exitPrice').nullable().optional(),
    stopLoss: positivePrice('stopLoss').nullable().optional(),
    takeProfit: positivePrice('takeProfit').nullable().optional(),
    positionSize: positivePrice('positionSize').nullable().optional(),
    outcome: z.enum(OUTCOMES).optional(),
    pnl: signedDecimal('pnl').nullable().optional(),
    riskReward: riskRewardDecimal.nullable().optional(),
    entryTime: isoDate('entryTime').optional(),
    exitTime: isoDate('exitTime').nullable().optional(),
    tradingSession: z.string().trim().min(1).max(32).nullable().optional(),
    strategy: z.string().trim().min(1).max(100).nullable().optional(),
    notes: tradeNoteField,
    beforeTradeNotes: tradeNoteField,
    duringTradeNotes: tradeNoteField,
    afterTradeNotes: tradeNoteField,
  })
  .strict();

export const listTradesQuerySchema = z.object({
  from: isoDate('from').optional(),
  to: isoDate('to').optional(),
  outcome: z.enum(OUTCOMES).optional(),
  instrument: z.string().trim().min(1).max(32).optional(),
  accountId: z.string().uuid('accountId must be a valid UUID').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z.enum(SORT_OPTIONS).default('entryTime:desc'),
});

export type CreateTradeInput = z.infer<typeof createTradeSchema>;
export type UpdateTradeInput = z.infer<typeof updateTradeSchema>;
export type ListTradesQuery = z.infer<typeof listTradesQuerySchema>;
