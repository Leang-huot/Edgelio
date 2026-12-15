import { z } from 'zod';

export const PERIODS = ['day', 'week', 'month'] as const;
export type AnalyticsPeriod = (typeof PERIODS)[number];

// Accept either full ISO-8601 datetime with offset or YYYY-MM-DD date string.
const dateOrIso = (label: string) =>
  z
    .string()
    .trim()
    .refine(
      (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isNaN(Date.parse(v)),
      { message: `${label} must be a valid ISO-8601 date or datetime` },
    )
    .transform((v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00.000Z`) : new Date(v)));

export const overviewQuerySchema = z.object({
  from: dateOrIso('from').optional(),
  to: dateOrIso('to').optional(),
  accountId: z.string().uuid('accountId must be a valid UUID').optional(),
  instrument: z.string().trim().min(1).max(32).optional(),
});

export const performanceQuerySchema = z.object({
  period: z.enum(PERIODS).default('day'),
  from: dateOrIso('from').optional(),
  to: dateOrIso('to').optional(),
  accountId: z.string().uuid('accountId must be a valid UUID').optional(),
});

export type OverviewQuery = z.infer<typeof overviewQuerySchema>;
export type PerformanceQuery = z.infer<typeof performanceQuerySchema>;
