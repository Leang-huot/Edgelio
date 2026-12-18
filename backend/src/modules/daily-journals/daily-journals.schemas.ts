import { z } from 'zod';
import { isValidDateKey } from '../../utils/timezone.js';

export const NO_TRADE_REASONS = [
  'NO_VALID_SETUP',
  'POOR_MARKET_CONDITIONS',
  'RISK_LIMIT_REACHED',
  'MARKET_CLOSED',
  'OTHER',
] as const;

export const DAILY_ACTIVITY_TYPES = ['NO_TRADE', 'TRADE'] as const;

export type NoTradeReason = (typeof NO_TRADE_REASONS)[number];
export type DailyActivityType = (typeof DAILY_ACTIVITY_TYPES)[number];

const dateKeySchema = (label: string) =>
  z
    .string()
    .trim()
    .refine(isValidDateKey, { message: `${label} must be a valid YYYY-MM-DD calendar date` });

const reflectionField = z
  .string()
  .max(5000, 'reflection must be at most 5000 characters')
  .transform((s) => (s.trim().length > 0 ? s.trim() : null))
  .nullable()
  .optional();

export const journalIdParamSchema = z.object({
  journalId: z.string().uuid('journalId must be a valid UUID'),
});

export const createNoTradeDaySchema = z
  .object({
    activityDate: dateKeySchema('activityDate').optional(),
    reason: z.enum(NO_TRADE_REASONS),
    reflection: reflectionField,
  })
  .strict();

export const updateDailyJournalSchema = z
  .object({
    reason: z.enum(NO_TRADE_REASONS).optional(),
    reflection: reflectionField,
  })
  .strict();

export const listDailyJournalsQuerySchema = z.object({
  from: dateKeySchema('from').optional(),
  to: dateKeySchema('to').optional(),
});

export const streakQuerySchema = z.object({
  historyDays: z.coerce.number().int().min(7).max(365).default(30),
});

export type CreateNoTradeDayInput = z.infer<typeof createNoTradeDaySchema>;
export type UpdateDailyJournalInput = z.infer<typeof updateDailyJournalSchema>;
export type ListDailyJournalsQuery = z.infer<typeof listDailyJournalsQuerySchema>;
export type StreakQuery = z.infer<typeof streakQuerySchema>;
